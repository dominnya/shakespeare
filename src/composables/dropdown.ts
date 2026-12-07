import type { Component, Ref } from "vue";

export interface MenuItem {
  label: string;
  icon?: Component;
  /** Destructive actions are tinted and separated from the rest */
  danger?: boolean;
  disabled?: boolean;
  action: () => unknown;
}

export interface SelectOption<T> {
  label: string;
  value: T;
  /** Secondary text below the label */
  hint?: string;
}

/**
 * State for a dropdown anchored inside `root`: open/closed (closing on
 * outside presses) and the highlighted item among `itemSelector` elements.
 *
 * The highlight is one explicit `active` index shared by pointer and
 * keyboard, like native menus: it follows the pointer, clears when the
 * pointer leaves, and moves with the arrow keys. Styling `:focus` instead
 * leaves stale highlights on items focused by a press or on open.
 */
export function useDropdown(
  root: Ref<HTMLElement | null>,
  itemSelector: string,
) {
  const open = ref(false);
  const active = ref(-1);

  /** Rendered by `<UiDropdownPanel>`, focusable so keys work without a highlight */
  const panel = () =>
    root.value?.querySelector<HTMLElement>("[data-dropdown-panel]") ?? null;

  function items(): HTMLElement[] {
    return [...(root.value?.querySelectorAll<HTMLElement>(itemSelector) ?? [])];
  }

  const enabled = (item: HTMLElement | undefined) =>
    !!item && item.getAttribute("aria-disabled") !== "true";

  /**
   * Highlights & focuses an item, `-1` keeps focus on the panel only.
   * Pointer-driven focus doesn't scroll: the item is already under the cursor.
   */
  function activate(index: number, byPointer = false) {
    const list = items();
    const item = list[index];
    if (index < 0 || !enabled(item)) {
      active.value = -1;
      panel()?.focus({ preventScroll: true });
      return;
    }
    active.value = index;
    item?.focus({ preventScroll: byPointer });
  }

  /** Next enabled item from `from` in `direction`, wrapping around. */
  function step(from: number, direction: 1 | -1): number {
    const list = items();
    for (let offset = 1; offset <= list.length; offset++) {
      const index = (from + direction * offset + list.length * 2) % list.length;
      if (enabled(list[index])) return index;
    }
    return -1;
  }

  /** Arrow/Home/End navigation, returns whether the key was handled. */
  function navigate(event: KeyboardEvent): boolean {
    const count = items().length;
    switch (event.key) {
      case "ArrowDown":
        activate(step(active.value < 0 ? -1 : active.value, 1));
        return true;
      case "ArrowUp":
        activate(step(active.value < 0 ? count : active.value, -1));
        return true;
      case "Home":
        activate(step(-1, 1));
        return true;
      case "End":
        activate(step(count, -1));
        return true;
      default:
        return false;
    }
  }

  /** Opens the panel; keyboard opens start on `keyboardIndex`. */
  async function show(byKeyboard: boolean, keyboardIndex = 0) {
    open.value = true;
    active.value = -1;
    await nextTick();
    if (!byKeyboard) return activate(-1);
    activate(keyboardIndex < 0 ? step(items().length, -1) : keyboardIndex);
  }

  /** Pointer handlers for an item / the panel. */
  function hover(index: number) {
    if (active.value !== index) activate(index, true);
  }
  function leave() {
    if (active.value !== -1) activate(-1, true);
  }

  function onPointerDown(event: PointerEvent) {
    if (open.value && !root.value?.contains(event.target as Node))
      open.value = false;
  }

  onMounted(() => document.addEventListener("pointerdown", onPointerDown));
  onBeforeUnmount(() =>
    document.removeEventListener("pointerdown", onPointerDown),
  );

  return { open, active, items, activate, navigate, show, hover, leave };
}

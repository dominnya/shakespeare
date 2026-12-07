import type { MaybeRefOrGetter } from "vue";

/** Calls `handler` on Escape while `active` is truthy. */
export function useEscapeKey(
  active: MaybeRefOrGetter<boolean>,
  handler: () => void,
) {
  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && toValue(active)) handler();
  }

  onMounted(() => window.addEventListener("keydown", onKeydown));
  onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
}

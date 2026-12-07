<script lang="ts" setup generic="T extends string | number">
import { PhCaretDown, PhCheck } from "@phosphor-icons/vue/compact";

import type { SelectOption } from "~/composables/dropdown";

const {
  options,
  id,
  placeholder = "Select…",
} = defineProps<{
  options: SelectOption<T>[];
  /** Lets a `<label for>` point at the trigger */
  id?: string;
  placeholder?: string;
}>();

const model = defineModel<T>({ required: true });

const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const { open, active, activate, navigate, show, hover, leave } = useDropdown(
  root,
  "[role=option]",
);
const listId = useId();

const selected = computed(() =>
  options.find(option => option.value === model.value),
);

const selectedIndex = () =>
  Math.max(
    options.findIndex(option => option.value === model.value),
    0,
  );

function onTriggerClick(event: MouseEvent) {
  if (open.value) return close(false);
  // `detail` is 0 for Enter/Space: start on the current value like a native
  // select. Pointer opens rely on the check mark until an option is hovered.
  show(event.detail === 0, selectedIndex());
}

function close(refocus = true) {
  open.value = false;
  if (refocus) trigger.value?.focus();
}

function choose(option: SelectOption<T>) {
  model.value = option.value;
  close();
}

function onTriggerKeydown(event: KeyboardEvent) {
  // Enter & Space click the trigger, see onTriggerClick
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    show(true, selectedIndex());
  }
}

function onListKeydown(event: KeyboardEvent) {
  if (navigate(event)) {
    event.preventDefault();
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    close();
  } else if (event.key === "Tab") {
    close(false);
  } else if (event.key.length === 1 && /\S/.test(event.key)) {
    // Type-ahead: jump to the next option starting with the letter
    const letter = event.key.toLowerCase();
    for (let step = 1; step <= options.length; step++) {
      const index = (active.value + step + options.length) % options.length;
      if (options[index]?.label.toLowerCase().startsWith(letter)) {
        activate(index);
        break;
      }
    }
  }
}
</script>
<template>
  <div ref="root" class="select">
    <button
      :id="id"
      ref="trigger"
      type="button"
      class="trigger"
      :class="{ active: open }"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="listId"
      @click="onTriggerClick"
      @keydown="onTriggerKeydown"
    >
      <span class="value" :class="{ placeholder: !selected }">
        {{ selected?.label ?? placeholder }}
      </span>
      <PhCaretDown :size="16" class="caret" />
    </button>
    <UiDropdownPanel
      :id="listId"
      :open="open"
      role="listbox"
      @keydown="onListKeydown"
      @pointerleave="leave"
    >
      <button
        v-for="(option, index) in options"
        :key="String(option.value)"
        type="button"
        role="option"
        tabindex="-1"
        class="option"
        :aria-selected="option.value === model"
        :data-active="index === active || undefined"
        @pointermove="hover(index)"
        @click="choose(option)"
      >
        <span class="text">
          <span class="label">{{ option.label }}</span>
          <span v-if="option.hint" class="hint">{{ option.hint }}</span>
        </span>
        <PhCheck v-if="option.value === model" :size="16" class="check" />
      </button>
    </UiDropdownPanel>
  </div>
</template>
<style lang="stylus" scoped>
.select
  position relative
  display inline-flex
  min-width 160px

.trigger
  display flex
  align-items center
  justify-content space-between
  gap ss-sm-10
  width 100%
  padding ss-sm-10 ss-md-12 ss-sm-10 ss-md-15

  border 1px solid cs-outline
  border-radius rs-md-6
  background-color transparent
  color cs-primary
  font-size fs-md-16
  text-align left
  cursor pointer
  transition border-color .2s ease

  &:hover, &.active
    border-color cs-dimmed

  &:focus-visible
    outline none
    border-color cs-secondary

  .value
    overflow hidden
    text-overflow ellipsis
    white-space nowrap

    &.placeholder
      color cs-dimmed

  .caret
    flex-shrink 0
    color cs-dimmed
    transition transform .2s ease

  &.active .caret
    transform rotate(180deg)

.option
  display flex
  align-items center
  justify-content space-between
  gap ss-md-12
  width 100%
  padding ss-sm-7 ss-sm-10

  border none
  border-radius rs-md-6
  background none
  color cs-secondary
  font-size fs-md-15
  text-align left
  cursor pointer

  .text
    display flex
    flex-direction column

  .hint
    font-size fs-md-14
    color cs-dimmed

  .check
    flex-shrink 0
    color cs-primary

  &[aria-selected=true]
    color cs-primary

  &:focus
    outline none

  &[data-active]
    background-color cs-hover-background
    color cs-primary
</style>

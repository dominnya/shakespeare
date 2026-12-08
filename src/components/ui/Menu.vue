<script lang="ts" setup>
import { PhDotsThree } from "@phosphor-icons/vue/compact";

import type { MenuItem } from "~/composables/dropdown";

const {
  items,
  label = "More actions",
  align = "end",
} = defineProps<{
  items: MenuItem[];
  /** Accessible name of the trigger */
  label?: string;
  align?: "start" | "end";
}>();

const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const { open, active, navigate, show, hover, leave } = useDropdown(
  root,
  "[role=menuitem]",
);
const id = useId();

function onTriggerClick(event: MouseEvent) {
  if (open.value) return close(false);
  // `detail` is 0 for clicks triggered by Enter/Space: start on the first
  // item. Pointer opens highlight nothing until an item is hovered.
  show(event.detail === 0);
}

function close(refocus = true) {
  open.value = false;
  if (refocus) trigger.value?.focus();
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    show(true, event.key === "ArrowDown" ? 0 : -1);
  }
}

function onMenuKeydown(event: KeyboardEvent) {
  if (navigate(event)) event.preventDefault();
  else if (event.key === "Escape") {
    event.preventDefault();
    close();
  } else if (event.key === "Tab") close(false);
}

function select(item: MenuItem) {
  if (item.disabled) return;
  close();
  item.action();
}
</script>
<template>
  <div ref="root" class="menu">
    <button
      ref="trigger"
      type="button"
      class="trigger"
      :class="{ active: open }"
      :aria-label="label"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-controls="id"
      @click="onTriggerClick"
      @keydown="onTriggerKeydown"
    >
      <slot name="trigger">
        <PhDotsThree :size="22" weight="bold" />
      </slot>
    </button>
    <UiDropdownPanel
      :id="id"
      :open="open"
      :align="align"
      role="menu"
      :aria-label="label"
      @keydown="onMenuKeydown"
      @pointerleave="leave"
    >
      <template v-for="(item, index) in items" :key="item.label">
        <div
          v-if="item.danger && index > 0 && !items[index - 1]?.danger"
          class="separator"
          role="separator"
        />
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          class="item"
          :class="{ danger: item.danger }"
          :data-active="index === active || undefined"
          :aria-disabled="item.disabled"
          @pointermove="hover(index)"
          @click="select(item)"
        >
          <component :is="item.icon" v-if="item.icon" :size="18" class="icon" />
          {{ item.label }}
        </button>
      </template>
    </UiDropdownPanel>
  </div>
</template>
<style lang="stylus" scoped>
.menu
  position relative
  display inline-flex

.trigger
  display flex
  align-items center
  justify-content center
  width 36px
  height 36px
  padding 0

  border none
  border-radius rs-circle
  background none
  color cs-dimmed
  cursor pointer
  transition background-color .2s ease, color .2s ease

  &:hover, &.active
    background-color cs-hover-background
    color cs-primary

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

.item
  display flex
  align-items center
  gap ss-sm-10
  width 100%
  padding ss-sm-7 ss-sm-10

  border none
  border-radius rs-md-6
  background none
  color cs-secondary
  font-size fs-md-15
  text-align left
  white-space nowrap
  cursor pointer

  .icon
    flex-shrink 0
    color cs-dimmed

  &:focus
    outline none

  &[data-active]
    background-color cs-hover-background
    color cs-primary

    .icon
      color cs-primary

  &.danger
    color cs-danger

    .icon
      color cs-danger

    &[data-active]
      background-color translucent(cs-danger, 12%)
      color cs-danger

      .icon
        color cs-danger

  &[aria-disabled=true]
    opacity .5
    cursor not-allowed

.separator
  height 1px
  margin ss-xs-3 ss-xs-5
  background-color cs-outline
</style>

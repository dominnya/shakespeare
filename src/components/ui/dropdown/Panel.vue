<script lang="ts" setup>
defineOptions({ inheritAttrs: false });

const { open, align = "start" } = defineProps<{
  open: boolean;
  /** Which edge of the trigger the panel lines up with */
  align?: "start" | "end";
}>();
</script>
<template>
  <Transition name="dropdown">
    <div
      v-if="open"
      class="panel"
      :class="align"
      tabindex="-1"
      data-dropdown-panel
      v-bind="$attrs"
    >
      <slot />
    </div>
  </Transition>
</template>
<style lang="stylus" scoped>
.panel
  position absolute
  top calc(100% + 6px)
  z-index 30

  display flex
  flex-direction column
  min-width 100%
  max-height 320px
  overflow-y auto
  // Wheeling over it never scrolls the page behind, even once at its end
  overscroll-behavior contain
  padding ss-xs-5

  border 1px solid cs-outline
  border-radius rs-lg-10
  background-color cs-background
  box-shadow rgba(0, 0, 0, .35) 0 10px 24px 0
  // Focused to receive keys while nothing is highlighted
  outline none

  &.start
    left 0
    transform-origin top left

  &.end
    right 0
    transform-origin top right

.dropdown-enter-active,
.dropdown-leave-active
  transition opacity .15s ease, transform .15s ease

.dropdown-enter-from,
.dropdown-leave-to
  opacity 0
  transform scale(.96) translateY(-4px)
</style>

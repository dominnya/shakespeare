<script lang="ts" setup>
const { toasts } = useToast();
</script>
<template>
  <div class="toaster" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast"
        :class="toast.tone"
      >
        {{ toast.message }}
      </div>
    </TransitionGroup>
  </div>
</template>
<style lang="stylus" scoped>
.toaster
  position fixed
  left 50%
  bottom ss-xl-25
  z-index 50
  transform translateX(-50%)

  display flex
  flex-direction column
  align-items center
  gap ss-sm-7
  pointer-events none

  // Above the bottom navigation bar
  @media screen and (max-width 950px)
    bottom 90px

.toast
  padding ss-sm-10 ss-lg-18
  border 1px solid cs-outline
  border-radius 999px
  background-color cs-overlay
  box-shadow rgba(0, 0, 0, .3) 0 8px 20px 0
  color cs-primary
  font-size fs-md-15
  white-space nowrap

  &.error
    border-color cs-danger

.toast-enter-active,
.toast-leave-active
  transition opacity .2s ease, transform .2s ease

.toast-enter-from,
.toast-leave-to
  opacity 0
  transform translateY(8px)
</style>

<script lang="ts" setup>
const { show, title } = defineProps<{
  show: boolean;
  title: string;
}>();

const emit = defineEmits<(event: "close") => void>();

useEscapeKey(
  () => show,
  () => emit("close"),
);
</script>
<template>
  <UiModal
    :title="title"
    class="visibility"
    :class="{ show }"
    :inert="!show"
    without-close-button
    @close="emit('close')"
  >
    <slot />
  </UiModal>
</template>
<style lang="stylus" scoped>
.visibility
  transition all .3s ease
  opacity 0
  pointer-events none
  z-index 100
  max-width 320px

  &.show
    transition all .3s ease
    opacity 1
    pointer-events auto
</style>

<script lang="ts" setup>
import { PhX } from "@phosphor-icons/vue/compact";

const { title, withoutCloseButton } = defineProps<{
  title?: string;
  withoutCloseButton?: boolean;
}>();

defineEmits<(event: "close") => void>();
</script>
<template>
  <div class="box" role="dialog" :aria-label="title">
    <div v-if="title || !withoutCloseButton" class="header">
      <span class="title">{{ title ?? "" }}</span>
      <button
        v-if="!withoutCloseButton"
        type="button"
        class="close"
        aria-label="Close"
        @click="$emit('close')"
      >
        <PhX :size="18" />
      </button>
    </div>
    <div class="content">
      <slot />
    </div>
  </div>
</template>
<style lang="stylus" scoped>
.box
  display flex
  flex-direction column
  max-width 400px
  width calc(100% - 32px)
  margin 0 ss-md-16

  border-radius rs-lg-10
  background-color cs-background
  box-shadow rgba(0, 0, 0, 0.2) 0 8px 16px 0
  border 1px solid cs-outline

  padding ss-sm-10

.header
  display flex
  justify-content space-between
  align-items center

  padding ss-sm-10

  .title
    font-size fs-md-16
    color cs-primary

  .close
    display flex
    padding 0
    background none
    border none
    transition color .3s ease
    cursor pointer
    color cs-dimmed

    &:hover, &:focus-visible
      transition color .3s ease
      color cs-primary

.content
  padding ss-sm-10
  font-size fs-md-15
  color cs-secondary
  overflow-wrap anywhere
</style>

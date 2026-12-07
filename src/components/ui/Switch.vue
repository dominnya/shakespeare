<script lang="ts" setup>
const model = defineModel<boolean>({ required: true });
</script>
<template>
  <button
    type="button"
    role="switch"
    class="switch"
    :class="{ on: model }"
    :aria-checked="model"
    @click="model = !model"
  >
    <span class="thumb" />
  </button>
</template>
<style lang="stylus" scoped>
.switch
  position relative
  flex-shrink 0
  width 40px
  height 22px
  padding 0

  border 1px solid cs-outline
  border-radius 999px
  background-color cs-outline
  cursor pointer
  transition background-color .2s ease, border-color .2s ease

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

  .thumb
    position absolute
    top 2px
    left 2px
    width 16px
    height 16px
    border-radius rs-circle
    background-color cs-dimmed
    transition transform .2s ease, background-color .2s ease

  &.on
    background-color cs-secondary
    border-color cs-secondary

    .thumb
      transform translateX(18px)
      background-color cs-background
</style>

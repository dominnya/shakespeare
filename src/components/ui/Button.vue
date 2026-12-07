<script lang="ts" setup>
const { variant } = defineProps<{
  variant?: "primary" | "secondary" | "danger";
}>();
</script>
<template>
  <button class="button" :class="variant ?? 'primary'">
    <slot />
  </button>
</template>
<style lang="stylus" scoped>
.button
  display inline-flex
  align-items center
  justify-content center
  gap ss-sm-7

  border-radius rs-sm-4
  outline none
  border none

  transition all .3s ease

  font-size fs-md-16
  cursor pointer
  white-space nowrap

  padding-left ss-lg-20
  padding-right ss-lg-20

  padding-top ss-sm-10
  padding-bottom ss-sm-10

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

  &:disabled
    cursor not-allowed
    opacity .5

  &.primary
    background-color cs-secondary
    color cs-outline
    fill cs-outline

    &:not(:disabled):hover
      background-color cs-primary

    &:not(:disabled):active
      opacity .5

  &.secondary
    background-color transparent
    border 1px solid cs-dimmed
    color cs-dimmed
    fill cs-dimmed

    &:not(:disabled):hover
      border 1px solid cs-secondary
      color cs-secondary
      fill cs-secondary

    &:not(:disabled):active
      opacity .5

  &.danger
    background-color transparent
    border 1px solid cs-danger
    color cs-danger

    &:not(:disabled):hover
      background-color cs-danger
      color cs-primary

    &:not(:disabled):active
      opacity .5
</style>

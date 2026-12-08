<script lang="ts" setup>
defineOptions({ inheritAttrs: false });

const { type, placeholder, fieldName } = defineProps<{
  type?: string;
  placeholder?: string;
  fieldName?: string;
}>();

const model = defineModel<string>({ default: "" });
</script>
<template>
  <input
    v-model="model"
    :type="type"
    :placeholder="placeholder"
    :name="fieldName"
    class="text input"
    v-bind="$attrs"
  />
</template>
<style lang="stylus" scoped>
.text
  background-color transparent
  border 1px solid cs-outline
  border-radius rs-md-6

  font-size fs-md-16
  color cs-primary
  outline none

  transition border .2s ease

  &::placeholder
    color cs-dimmed

  &:focus
    border 1px solid cs-dimmed

    transition border .2s ease

  &:disabled
    background-color cs-disabled-input
    color cs-dimmed

.input
  appearance none

  padding-top ss-sm-10
  padding-bottom ss-sm-10

  padding-left ss-md-15
  padding-right ss-md-15
</style>

<script lang="ts" setup>
defineOptions({ inheritAttrs: false });

const { label, note } = defineProps<{
  label: string;
  note?: string;
}>();
</script>
<template>
  <div class="label">
    <label v-bind="$attrs">{{ label }}</label>
    <span v-if="note" class="note" aria-hidden="true">·</span>
    <span v-if="note" class="note">{{ note }}</span>
  </div>
</template>
<style lang="stylus" scoped>
.label
  display flex
  gap ss-xs-5
  color cs-primary
  font-size fs-md-16

  .note
    color cs-secondary
</style>

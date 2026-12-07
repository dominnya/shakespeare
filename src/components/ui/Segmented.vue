<script lang="ts" setup generic="T extends string | number | boolean">
import type { SelectOption } from "~/composables/dropdown";

const { options, label } = defineProps<{
  options: SelectOption<T>[];
  /** Accessible name of the group */
  label?: string;
}>();

const model = defineModel<T>({ required: true });

function onKeydown(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
    event.key
  ];
  if (!step) return;
  event.preventDefault();
  const index = options.findIndex(option => option.value === model.value);
  const next = options[(index + step + options.length) % options.length];
  if (next) model.value = next.value;
  (event.currentTarget as HTMLElement)
    .querySelector<HTMLElement>("[aria-checked=true]")
    ?.focus();
}
</script>
<template>
  <div
    class="segmented"
    role="radiogroup"
    :aria-label="label"
    @keydown="onKeydown"
  >
    <button
      v-for="option in options"
      :key="String(option.value)"
      type="button"
      role="radio"
      class="segment"
      :aria-checked="option.value === model"
      :tabindex="option.value === model ? 0 : -1"
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </div>
</template>
<style lang="stylus" scoped>
.segmented
  display inline-flex
  padding ss-xxs-2
  border 1px solid cs-outline
  border-radius rs-md-6

.segment
  padding ss-xs-5 ss-md-12
  border none
  border-radius rs-sm-4
  background none
  color cs-dimmed
  font-size fs-md-15
  cursor pointer
  transition background-color .2s ease, color .2s ease

  &:hover
    color cs-secondary

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 1px

  &[aria-checked=true]
    background-color cs-outline
    color cs-primary
</style>

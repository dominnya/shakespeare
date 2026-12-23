<script lang="ts" setup>
import { PhX } from "@phosphor-icons/vue/compact";

import type { SearchFilter } from "~/utils/search";

const { filter, removable } = defineProps<{
  filter: SearchFilter;
  removable?: boolean;
}>();

defineEmits<(event: "remove") => void>();

// Days read as dates, the rest as typed
const value = computed(() =>
  isDateKey(filter.key)
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        startOfDay(filter.value),
      )
    : filter.value,
);
</script>
<template>
  <span class="chip">
    <span class="key">{{ filter.key }}:</span>
    {{ value }}
    <button
      v-if="removable"
      type="button"
      class="remove"
      :aria-label="`Remove the ${filter.key} filter`"
      @click.stop="$emit('remove')"
    >
      <PhX :size="12" weight="bold" />
    </button>
  </span>
</template>
<style lang="stylus" scoped>
.chip
  display inline-flex
  align-items center
  gap ss-xs-3
  padding ss-xxs-2 ss-sm-7
  border-radius rs-sm-4
  background-color cs-outline
  font-size fs-md-14
  color cs-primary
  white-space nowrap

.key
  font-weight 600
  color cs-secondary

.remove
  display flex
  padding 0
  border none
  background none
  color cs-dimmed
  cursor pointer
  transition color .2s ease

  &:hover, &:focus-visible
    color cs-primary
    outline none
</style>

<script lang="ts" setup>
const { date, views, size } = defineProps<{
  date: string;
  views: number;
  size?: number | null;
}>();

const sameYear = computed(
  () => new Date(date).getFullYear() === new Date().getFullYear(),
);
</script>
<template>
  <div class="info">
    <span class="timestamp">
      <!-- Formatted in the viewer's locale & time zone without hydration mismatches -->
      <NuxtTime
        :datetime="date"
        :year="sameYear ? undefined : 'numeric'"
        month="short"
        day="numeric"
        hour="numeric"
        minute="2-digit"
      />
      <template v-if="size"> · {{ formatBytes(size) }}</template>
    </span>
    <div class="views">
      <span class="count">{{ views }}</span>
      <span class="label">{{ views === 1 ? "View" : "Views" }}</span>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
.info
  display flex
  justify-content space-between
  gap ss-sm-10

  padding-left ss-sm-10
  padding-right ss-sm-10

  .timestamp
    font-size fs-md-15
    color cs-secondary

  .views
    display flex
    gap ss-xs-3

    .count
      font-size fs-md-16
      color cs-primary

    .label
      font-size fs-md-16
      color cs-secondary
</style>

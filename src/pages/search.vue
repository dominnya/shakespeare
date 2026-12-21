<script lang="ts" setup>
import type { MediaKind } from "#shared/types/api";

useHead({
  title: "Search",
});

const query = ref("");
const kind = ref<MediaKind>();
const username = ref("");
const from = ref<string>();
const to = ref<string>();

// Days are picked in the viewer's time zone and searched as the instants
// from the start of the first to the end of the last
const range = computed(() => ({
  from: from.value ? startOfDay(from.value).toISOString() : undefined,
  to: to.value ? startOfDay(to.value, 1).toISOString() : undefined,
}));

// Filters alone are enough to search
const idle = computed(
  () =>
    !query.value && !kind.value && !username.value && !from.value && !to.value,
);
</script>
<template>
  <div>
    <UiSearchHeader
      v-model:query="query"
      v-model:kind="kind"
      v-model:username="username"
      v-model:from="from"
      v-model:to="to"
    />
    <UiUploads
      :filename="query"
      :kind="kind"
      :username="username || undefined"
      :from="range.from"
      :to="range.to"
      :idle="idle"
    >
      <template #idle>
        <span class="center">
          Type your search query to find something 👏
        </span>
      </template>
      <template #no-posts>
        <span class="center">
          No posts were found, maybe try tweaking some filters?
        </span>
      </template>
    </UiUploads>
  </div>
</template>
<style lang="stylus" scoped>
.center
  display flex
  justify-content center
  align-items center
  color cs-dimmed
  text-align center

  padding ss-xxl-48 ss-xl-25
</style>

<script lang="ts" setup>
import type { MediaKind } from "#shared/types/api";

useHead({
  title: "Search",
});

const query = ref("");
const kind = ref<MediaKind>();
const username = ref("");

// Filters alone are enough to search
const idle = computed(() => !query.value && !kind.value && !username.value);
</script>
<template>
  <div>
    <UiSearchHeader
      v-model:query="query"
      v-model:kind="kind"
      v-model:username="username"
    />
    <UiUploads
      :filename="query"
      :kind="kind"
      :username="username || undefined"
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

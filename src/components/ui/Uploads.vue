<script lang="ts" setup>
import type { MediaKind } from "#shared/types/api";

const {
  username,
  filename = "",
  kind,
  from,
  to,
  quantity = 10,
  idle = false,
} = defineProps<{
  /** Only uploads by this user */
  username?: string;
  /** Search query */
  filename?: string;
  kind?: MediaKind;
  /** Uploaded at or after this instant (ISO 8601) */
  from?: string;
  /** Uploaded before this instant (ISO 8601) */
  to?: string;
  /** Uploads per page */
  quantity?: number;
  /** Nothing to search for yet, don't fetch */
  idle?: boolean;
}>();

function query(page: number) {
  return {
    quantity,
    page,
    username,
    filename: filename || undefined,
    kind,
    from,
    to,
  };
}

// Has to run before the first await to reach template refs
defineExpose({ reset, remove });

// The first page is rendered on the server, the rest loads on scroll
const { data: firstPage, error: firstError } = await useFetch<UploadItem[]>(
  "/api/search",
  {
    query: query(1),
    key: `uploads:${username ?? ""}:${filename}:${kind ?? ""}:${from ?? ""}:${to ?? ""}`,
    watch: false,
    immediate: !idle,
  },
);

type Status = "idle" | "loading" | "done" | "error";

const items = ref<UploadItem[]>(firstPage.value ?? []);
const page = ref(firstPage.value ? 1 : 0);
const status = ref<Status>(
  firstError.value
    ? "error"
    : firstPage.value && firstPage.value.length < quantity
      ? "done"
      : "idle",
);
const error = ref(firstError.value ? errorMessage(firstError.value) : "");

// Responses for outdated filters are dropped
let generation = 0;
let sentinelVisible = false;

async function loadMore() {
  if (idle || status.value === "loading" || status.value === "done") return;

  const current = generation;
  status.value = "loading";

  try {
    const result = await $fetch<UploadItem[]>("/api/search", {
      query: query(page.value + 1),
    });
    if (current !== generation) return;

    items.value.push(...result);
    page.value++;
    status.value = result.length < quantity ? "done" : "idle";
  } catch (cause) {
    if (current !== generation) return;
    error.value = errorMessage(cause);
    status.value = "error";
    return;
  }

  // Keep filling while the end of the list is still on screen
  if (sentinelVisible) await nextTick(loadMore);
}

function reset() {
  generation++;
  items.value = [];
  page.value = 0;
  error.value = "";
  status.value = "idle";
  loadMore();
}

watch(() => [username, filename, kind, from, to, idle], reset);

const sentinel = ref<HTMLElement | null>(null);
let observer: IntersectionObserver | undefined;

onMounted(() => {
  observer = new IntersectionObserver(
    ([entry]) => {
      sentinelVisible = !!entry?.isIntersecting;
      if (sentinelVisible) loadMore();
    },
    { rootMargin: "400px" },
  );
  if (sentinel.value) observer.observe(sentinel.value);
});

onBeforeUnmount(() => observer?.disconnect());

/** Removes an upload from the list without refetching. */
function remove(id: number) {
  items.value = items.value.filter(item => item.id !== id);
}
</script>
<template>
  <div v-if="idle">
    <slot name="idle">
      <span class="center">Nothing just yet...</span>
    </slot>
  </div>
  <template v-else>
    <div class="posts" v-bind="$attrs">
      <slot name="posts" :posts="items">
        <div v-for="post in items" :key="post.id">
          <UiPostInner :upload="post" />
        </div>
      </slot>
    </div>
    <div v-if="status === 'loading'">
      <slot name="pending">
        <span class="center">
          <UiLoader />
        </span>
      </slot>
    </div>
    <div v-else-if="status === 'error'" class="center error">
      <span>{{ error }}</span>
      <UiButton variant="secondary" type="button" @click="loadMore"
        >Retry</UiButton
      >
    </div>
    <div v-else-if="status === 'done' && !items.length">
      <slot name="no-posts">
        <span class="center">
          No posts over here.&nbsp;
          <NuxtLink to="/upload" class="link">Make one</NuxtLink>! 🌎
        </span>
      </slot>
    </div>
    <div v-else-if="status === 'done' && page > 1">
      <slot name="no-posts-left">
        <span class="center">No more posts over here...</span>
      </slot>
    </div>
  </template>
  <div ref="sentinel" aria-hidden="true" class="sentinel" />
</template>
<style lang="stylus" scoped>
.posts > div
  border-bottom 1px solid cs-outline

.sentinel
  height 1px

.center
  display flex
  justify-content center
  align-items center
  color cs-dimmed
  text-align center

  padding ss-xl-25

  .link
    color cs-secondary
    text-decoration none

    &:hover
      text-decoration underline
      text-underline-offset 3px
      text-decoration-thickness 1px

.error
  flex-direction column
  gap ss-md-12
</style>

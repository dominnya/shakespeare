<script lang="ts" setup>
import { PhFunnel } from "@phosphor-icons/vue/compact";

import type { MediaKind } from "#shared/types/api";

const query = defineModel<string>("query", { default: "" });
const kind = defineModel<MediaKind | undefined>("kind");
const username = defineModel<string>("username", { default: "" });

const { isAdmin } = useSession();
const filterModalOpened = ref(false);

// Typing is debounced so every keystroke doesn't trigger a search
const draft = ref(query.value);
let timeout: ReturnType<typeof setTimeout> | undefined;
watch(draft, value => {
  clearTimeout(timeout);
  timeout = setTimeout(() => (query.value = value.trim()), 300);
});
onBeforeUnmount(() => clearTimeout(timeout));

const kinds: { label: string; value: MediaKind | undefined }[] = [
  { label: "All", value: undefined },
  { label: "Images", value: "image" },
  { label: "Videos", value: "video" },
  { label: "Audio", value: "audio" },
  { label: "Text", value: "text" },
  { label: "Other", value: "other" },
];

const activeFilters = computed(
  () => Number(!!kind.value) + Number(!!username.value),
);

const usernameDraft = ref(username.value);
function applyUsername() {
  username.value = usernameDraft.value.trim().replace(/^@/, "").toLowerCase();
}

function clearFilters() {
  kind.value = undefined;
  username.value = "";
  usernameDraft.value = "";
}
</script>
<template>
  <div class="header">
    <UiInput
      v-model="draft"
      type="search"
      placeholder="Search by name..."
      aria-label="Search uploads"
      class="searchbar"
      autofocus
    />
    <UiButton
      class="filter"
      :class="{ active: activeFilters > 0 }"
      variant="secondary"
      type="button"
      :aria-expanded="filterModalOpened"
      aria-label="Filters"
      @click="filterModalOpened = !filterModalOpened"
    >
      <PhFunnel :size="20" weight="fill" />
      <span v-if="activeFilters" class="count">{{ activeFilters }}</span>
    </UiButton>
    <UiSearchFilter
      class="dropdown"
      :show="filterModalOpened"
      title="Filter"
      @close="filterModalOpened = false"
    >
      <div class="filters">
        <div class="group">
          <span class="label">Type</span>
          <div class="chips">
            <button
              v-for="option in kinds"
              :key="option.label"
              type="button"
              class="chip"
              :class="{ selected: kind === option.value }"
              @click="kind = option.value"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
        <form v-if="isAdmin" class="group" @submit.prevent="applyUsername">
          <label class="label" for="filter-username">Uploaded by</label>
          <UiInput
            id="filter-username"
            v-model="usernameDraft"
            placeholder="username"
            @blur="applyUsername"
          />
        </form>
        <div class="footer">
          <UiButton variant="secondary" type="button" @click="clearFilters">
            Clear
          </UiButton>
          <UiButton type="button" @click="filterModalOpened = false"
            >Done</UiButton
          >
        </div>
      </div>
    </UiSearchFilter>
  </div>
</template>
<style lang="stylus" scoped>
.header
  position relative
  display flex
  justify-content center
  align-items center

  gap ss-md-15
  padding ss-sm-10 ss-xl-25

  border-bottom 1px solid cs-outline

  .searchbar
    flex-grow 1
    min-width 0

  .filter
    position relative
    // Setting font size to 16 would lead to empty space in button
    font-size 0
    padding-left ss-md-12
    padding-right ss-md-12

    &.active
      border-color cs-secondary
      color cs-secondary

    .count
      position absolute
      top -6px
      right -6px
      min-width 16px
      height 16px
      border-radius 8px
      background-color cs-secondary
      color cs-background
      font-size fs-sm-10
      line-height 16px

  .dropdown
    position absolute
    right ss-xl-25
    bottom - ss-sm-10
    transform translateY(100%)
    margin 0

.filters
  display flex
  flex-direction column
  gap ss-lg-18

  .group
    display flex
    flex-direction column
    gap ss-sm-10

  .label
    font-size fs-md-14
    color cs-dimmed

  .chips
    display flex
    flex-wrap wrap
    gap ss-sm-7

  .chip
    padding ss-xs-5 ss-md-12
    border 1px solid cs-outline
    border-radius 999px
    background none
    color cs-secondary
    font-size fs-md-14
    cursor pointer
    transition all .2s ease

    &:hover
      border-color cs-dimmed

    &.selected
      background-color cs-secondary
      border-color cs-secondary
      color cs-background

  .footer
    display flex
    justify-content flex-end
    gap ss-sm-10
</style>

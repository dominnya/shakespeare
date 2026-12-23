<script lang="ts" setup>
useHead({
  title: "Home",
});

// The feed narrows down as you search. Kept while browsing, so results are
// still there on the way back from one.
const search = useState("search", () => "");
const params = computed(() => searchParams(parseSearch(search.value)));
</script>
<template>
  <div>
    <div class="header">
      <UiSearchBar v-model="search" />
    </div>
    <UiUploads v-bind="params">
      <template v-if="search" #no-posts>
        <span class="center">
          Nothing matches this search, maybe try other filters?
        </span>
      </template>
    </UiUploads>
  </div>
</template>
<style lang="stylus" scoped>
.header
  padding ss-sm-10 ss-xl-25
  border-bottom 1px solid cs-outline

  @media screen and (max-width 468px)
    padding ss-sm-10 ss-md-15

.center
  display flex
  justify-content center
  color cs-dimmed
  text-align center
  padding ss-xxl-48 ss-xl-25
</style>

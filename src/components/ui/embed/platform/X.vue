<script lang="ts" setup>
import type { PreviewCard } from "~/utils/previewCard";

const { card } = defineProps<{ card: PreviewCard }>();

const embed = computed(() => card.embed);
const title = computed(() =>
  embed.value.enabled ? embed.value.title : embed.value.pageTitle,
);
// `twitter:card`: summary_large_image or summary
const large = computed(() => !embed.value.enabled || embed.value.largeImage);
const handle = computed(
  () =>
    `@${card.sender.name.toLowerCase().replace(/[^a-z0-9_]/g, "") || "you"}`,
);
</script>
<template>
  <!-- Image cards; players need X to allow-list the site -->
  <div class="x">
    <UiAvatar
      :src="card.sender.avatar"
      :nickname="card.sender.name"
      :size="40"
    />
    <div class="post">
      <div class="meta">
        <span class="name">{{ card.sender.name }}</span>
        <span class="handle">{{ handle }} · 1m</span>
      </div>
      <span class="url">{{ card.url }}</span>

      <template v-if="card.direct && card.kind !== 'image'" />
      <div v-else-if="large" class="large">
        <div class="frame">
          <UiEmbedPlatformMedia
            :src="card.image"
            :aspect="1.91"
            :placeholder="card.placeholder"
          />
          <span v-if="title" class="overlay">{{ title }}</span>
        </div>
        <span class="from">From {{ card.host }}</span>
      </div>
      <div v-else class="small">
        <UiEmbedPlatformMedia
          class="image"
          :src="card.image"
          square
          :placeholder="card.placeholder"
        />
        <div class="text">
          <span class="host">{{ card.host }}</span>
          <span v-if="title" class="title">{{ title }}</span>
          <span v-if="embed.enabled && embed.description" class="description">
            {{ embed.description }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// X's dark ("Lights out") theme
.x
  display flex
  gap 12px
  padding 14px 16px
  border-radius 10px
  background-color #000
  font-family -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif

.post
  display flex
  flex-direction column
  gap 4px
  min-width 0
  flex 1

.meta
  display flex
  align-items baseline
  gap 4px
  min-width 0

.name
  color #e7e9ea
  font-size 15px
  font-weight 700

.handle
  overflow hidden
  color #71767b
  font-size 15px
  text-overflow ellipsis
  white-space nowrap

.url
  color #1d9bf0
  font-size 15px
  overflow-wrap anywhere

.large
  display flex
  flex-direction column
  gap 4px
  max-width 420px
  margin-top 8px

.frame
  position relative
  overflow hidden
  border 1px solid #2f3336
  border-radius 16px

.overlay
  position absolute
  left 12px
  bottom 12px
  max-width calc(100% - 24px)
  overflow hidden
  padding 1px 6px
  border-radius 4px
  background-color rgba(0, 0, 0, .77)
  color #fff
  font-size 13px
  text-overflow ellipsis
  white-space nowrap

.from
  color #71767b
  font-size 13px

.small
  display flex
  overflow hidden
  max-width 420px
  margin-top 8px
  border 1px solid #2f3336
  border-radius 16px

  .image
    flex-shrink 0
    width 130px
    border-right 1px solid #2f3336

  .text
    display flex
    flex-direction column
    justify-content center
    gap 2px
    min-width 0
    padding 12px

.host
  color #71767b
  font-size 15px

.title
  color #e7e9ea
  font-size 15px
  overflow hidden
  text-overflow ellipsis
  white-space nowrap

.description
  display -webkit-box
  overflow hidden
  color #71767b
  font-size 15px
  -webkit-line-clamp 2
  -webkit-box-orient vertical
</style>

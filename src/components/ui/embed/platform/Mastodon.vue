<script lang="ts" setup>
import type { PreviewCard } from "~/utils/previewCard";

const { card } = defineProps<{ card: PreviewCard }>();

const embed = computed(() => card.embed);
const title = computed(() =>
  card.direct
    ? card.fileName
    : embed.value.enabled
      ? embed.value.title
      : embed.value.pageTitle,
);
// Videos come with an oEmbed player; wide images show large
const large = computed(
  () => !!card.video || !embed.value.enabled || embed.value.largeImage,
);
const showMedia = computed(() => !card.direct || card.kind === "image");
</script>
<template>
  <div class="mastodon">
    <div class="header">
      <UiAvatar
        :src="card.sender.avatar"
        :nickname="card.sender.name"
        :size="46"
      />
      <div class="names">
        <span class="name">{{ card.sender.name }}</span>
        <span class="time">1m</span>
      </div>
    </div>
    <span class="url">{{ card.url }}</span>
    <div class="card" :class="{ large }">
      <UiEmbedPlatformMedia
        v-if="showMedia"
        class="image"
        :src="card.image"
        :aspect="large ? card.aspect : 1"
        :square="!large"
        :play="!!card.video"
        :placeholder="card.placeholder"
      />
      <div class="text">
        <span class="host">{{
          (embed.enabled && embed.siteName) || card.host
        }}</span>
        <span v-if="title" class="title">{{ title }}</span>
        <span v-if="embed.enabled && embed.description" class="description">
          {{ embed.description }}
        </span>
        <span v-if="embed.enabled && embed.author" class="author">
          By {{ embed.author }}
        </span>
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// Mastodon's default dark theme
.mastodon
  display flex
  flex-direction column
  gap 8px
  padding 16px
  border-radius 10px
  background-color #191b22
  font-family mastodon-font-sans-serif, Roboto, "Segoe UI", sans-serif

.header
  display flex
  align-items center
  gap 10px

.names
  display flex
  align-items baseline
  justify-content space-between
  flex 1

.name
  color #fff
  font-size 15px
  font-weight 500

.time
  color #9baec8
  font-size 14px

.url
  color #8c8dff
  font-size 15px
  overflow-wrap anywhere

.card
  display flex
  overflow hidden
  max-width 440px
  border 1px solid #393f4f
  border-radius 8px

  .image
    flex-shrink 0
    width 112px
    border-right 1px solid #393f4f

  &.large
    flex-direction column

    .image
      width 100%
      border-right none
      border-bottom 1px solid #393f4f

.text
  display flex
  flex-direction column
  gap 2px
  min-width 0
  padding 12px 14px

.host
  color #9baec8
  font-size 13px

.title
  color #fff
  font-size 15px
  font-weight 500

.description
  display -webkit-box
  overflow hidden
  color #9baec8
  font-size 14px
  -webkit-line-clamp 2
  -webkit-box-orient vertical

.author
  margin-top 4px
  color #d9e1e8
  font-size 13px
</style>

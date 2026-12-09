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
const small = computed(() => embed.value.enabled && !embed.value.largeImage);
const showMedia = computed(() => !card.direct || card.kind === "image");
</script>
<template>
  <!-- Plays only allow-listed video sites, others show the image -->
  <div class="slack">
    <UiAvatar
      :src="card.sender.avatar"
      :nickname="card.sender.name"
      :size="36"
    />
    <div class="message">
      <div class="meta">
        <span class="name">{{ card.sender.name }}</span>
        <span class="time">12:00 PM</span>
      </div>
      <span class="url">{{ card.url }}</span>
      <div class="attachment" :class="{ small }">
        <div class="text">
          <span class="site">
            <span class="favicon" />
            {{ (embed.enabled && embed.siteName) || card.host }}
          </span>
          <span v-if="title" class="title">{{ title }}</span>
          <span v-if="embed.enabled && embed.description" class="description">
            {{ embed.description }}
          </span>
        </div>
        <UiEmbedPlatformMedia
          v-if="showMedia"
          class="image"
          :src="card.image"
          :aspect="card.aspect"
          :square="small"
          :placeholder="card.placeholder"
        />
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// Slack's dark theme
.slack
  display flex
  gap 10px
  padding 14px 16px
  border-radius 10px
  background-color #1a1d21
  font-family Lato, "Slack-Lato", "Helvetica Neue", Helvetica, Arial, sans-serif

.message
  display flex
  flex-direction column
  gap 4px
  min-width 0
  flex 1

.meta
  display flex
  align-items baseline
  gap 8px

.name
  color #d1d2d3
  font-size 15px
  font-weight 900

.time
  color #ababad
  font-size 12px

.url
  color #1d9bd1
  font-size 15px
  overflow-wrap anywhere

.attachment
  display grid
  gap 6px
  max-width 400px
  padding-left 12px
  border-left 4px solid #35373b

  .text
    display flex
    flex-direction column
    gap 3px
    min-width 0

  .image
    max-width 360px
    border-radius 8px

  &.small
    grid-template-columns 1fr 72px

    .image
      width 72px

.site
  display flex
  align-items center
  gap 6px
  color #d1d2d3
  font-size 14px
  font-weight 700

.favicon
  width 16px
  height 16px
  border-radius 4px
  background-color #4a4d55

.title
  color #1d9bd1
  font-size 15px
  font-weight 700

.description
  color #d1d2d3
  font-size 15px
  white-space pre-line
  overflow-wrap anywhere
</style>

<script lang="ts" setup>
import type { PreviewCard } from "~/utils/previewCard";

const { card } = defineProps<{ card: PreviewCard }>();

const embed = computed(() => card.embed);
const playable = computed(() => !!card.video);
// Direct links show the file itself: images & videos inline, audio in a
// player, other files only as the link
const direct = computed(() => card.direct);
</script>
<template>
  <div class="discord">
    <UiAvatar
      :src="card.sender.avatar"
      :nickname="card.sender.name"
      :size="40"
    />
    <div class="message">
      <div class="meta">
        <span class="name">{{ card.sender.name }}</span>
        <span class="time">Today at 12:00</span>
      </div>
      <span class="url">{{ card.url }}</span>

      <template v-if="direct">
        <div v-if="card.kind === 'audio'" class="audio">
          <div class="audio-file">
            <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
              <path
                d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm-1 1.5L18.5 9H13zM10 18a2 2 0 1 1 2-2v-5h3v2h-2v5a2 2 0 0 1-3 0"
                fill="#949ba4"
              />
            </svg>
            <div class="audio-name">
              <span class="file">{{ card.fileName }}</span>
              <span class="size">{{ card.size }}</span>
            </div>
          </div>
          <div class="audio-controls">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M8 5.5v13l10.5-6.5z" fill="#dbdee1" />
            </svg>
            <span class="audio-time">0:00 / {{ card.duration || "3:04" }}</span>
            <span class="audio-bar" />
          </div>
        </div>
        <UiEmbedPlatformMedia
          v-else-if="card.kind === 'image' || playable"
          class="bare"
          :src="card.image"
          :aspect="card.aspect"
          :play="playable"
          :placeholder="card.placeholder"
        />
      </template>

      <UiEmbedDiscordComponents
        v-else-if="card.discord"
        :payload="card.discord"
        :media="card.media"
        :video="card.video"
        :poster="card.image"
        :duration="card.duration"
        :placeholder="card.placeholder"
      />

      <!-- Provider & author come from oEmbed, the colour from theme-color -->
      <div
        v-else-if="embed.enabled"
        class="embed"
        :class="{ thumbnail: !embed.largeImage && !playable }"
        :style="{ borderLeftColor: embed.color }"
      >
        <div class="text">
          <span v-if="embed.siteName" class="provider">{{
            embed.siteName
          }}</span>
          <span v-if="embed.author" class="author">{{ embed.author }}</span>
          <span v-if="embed.title" class="title">{{ embed.title }}</span>
          <span v-if="embed.description" class="description">
            {{ embed.description }}
          </span>
        </div>
        <UiEmbedPlatformMedia
          class="image"
          :src="card.image"
          :aspect="card.aspect"
          :square="!embed.largeImage && !playable"
          :play="playable"
          :placeholder="card.placeholder"
        />
      </div>
      <UiEmbedPlatformMedia
        v-else
        class="bare"
        :src="card.image"
        :aspect="card.aspect"
        :play="playable"
        :placeholder="card.placeholder"
      />
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// Discord's dark theme
.discord
  display flex
  gap 16px
  padding 16px
  border-radius 10px
  background-color #313338
  font-family "gg sans", "Noto Sans", "Helvetica Neue", Helvetica, Arial, sans-serif

.message
  display flex
  flex-direction column
  gap 3px
  min-width 0
  flex 1

.meta
  display flex
  align-items baseline
  gap 7px

.name
  color #f2f3f5
  font-weight 500

.time
  color #949ba4
  font-size 12px

.url
  color #00a8fc
  font-size 15px
  overflow-wrap anywhere

.embed
  display grid
  gap 10px
  max-width 432px
  margin-top 3px
  padding 10px 16px 16px 12px
  border-left 4px solid
  border-radius 4px
  background-color #2b2d31

  .text
    display flex
    flex-direction column
    gap 5px
    min-width 0

  .provider
    color #dbdee1
    font-size 12px

  .author
    color #f2f3f5
    font-size 14px
    font-weight 600

  .title
    color #00a8fc
    font-size 16px
    font-weight 600

  .description
    color #dbdee1
    font-size 14px
    white-space pre-line
    overflow-wrap anywhere

  .image
    border-radius 4px

  &.thumbnail
    grid-template-columns 1fr 80px

    .image
      width 80px

.bare
  max-width 400px
  margin-top 3px
  border-radius 8px

.audio
  display flex
  flex-direction column
  gap 10px
  max-width 400px
  margin-top 3px
  padding 12px
  border 1px solid #26272b
  border-radius 8px
  background-color #2b2d31

.audio-file
  display flex
  align-items center
  gap 8px

.audio-name
  display flex
  flex-direction column
  min-width 0

  .file
    color #00a8fc
    font-size 15px
    overflow hidden
    text-overflow ellipsis
    white-space nowrap

  .size
    color #949ba4
    font-size 12px

.audio-controls
  display flex
  align-items center
  gap 10px
  padding 6px 10px
  border-radius 4px
  background-color #1e1f22

.audio-time
  color #dbdee1
  font-size 12px
  font-variant-numeric tabular-nums

.audio-bar
  flex 1
  height 6px
  border-radius 3px
  background-color #4e5058
</style>

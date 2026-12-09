<script lang="ts" setup>
import type { PreviewCard } from "~/utils/previewCard";

const { card } = defineProps<{ card: PreviewCard }>();

const embed = computed(() => card.embed);
const small = computed(
  () => embed.value.enabled && !embed.value.largeImage && !card.video,
);
// Direct links to other files get no picture
const showMedia = computed(
  () => !card.direct || card.kind === "image" || !!card.video,
);
</script>
<template>
  <!-- Site name, title, description & image from Open Graph -->
  <div class="telegram">
    <div class="bubble">
      <span class="url">{{ card.url }}</span>
      <div class="card" :class="{ small }">
        <div class="text">
          <span class="site">{{
            (embed.enabled && embed.siteName) || card.host
          }}</span>
          <span v-if="embed.enabled && embed.title" class="title">{{
            embed.title
          }}</span>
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
          :play="!!card.video"
          :duration="card.video ? card.duration : ''"
          :placeholder="card.placeholder"
        />
      </div>
      <span class="time">12:00</span>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// Telegram's night theme
.telegram
  padding 16px
  border-radius 10px
  background-color #0e1621
  font-family -apple-system, "Segoe UI", Roboto, sans-serif

.bubble
  display flex
  flex-direction column
  gap 5px
  max-width 380px
  padding 7px 10px
  border-radius 12px 12px 12px 4px
  background-color #182533

.url
  color #6ab3f3
  font-size 14px
  overflow-wrap anywhere

.card
  display grid
  gap 5px
  padding-left 10px
  border-left 2px solid #6ab3f3

  .text
    display flex
    flex-direction column
    gap 2px
    min-width 0

  .site
    color #6ab3f3
    font-size 14px
    font-weight 600

  .title
    color #f5f5f5
    font-size 14px
    font-weight 600

  .description
    color #f5f5f5
    font-size 14px
    white-space pre-line
    overflow-wrap anywhere

  .image
    margin-top 3px
    border-radius 6px

  &.small
    grid-template-columns 1fr 56px

    .image
      width 56px
      margin-top 0

.time
  align-self flex-end
  color #6d7f8f
  font-size 12px
</style>

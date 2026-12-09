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
const showMedia = computed(() => !card.direct || card.kind === "image");
</script>
<template>
  <!-- The image cropped wide, with the title & site below -->
  <div class="linkedin">
    <div class="header">
      <UiAvatar
        :src="card.sender.avatar"
        :nickname="card.sender.name"
        :size="48"
      />
      <div class="names">
        <span class="name">{{ card.sender.name }}</span>
        <span class="time">Now · 🌐</span>
      </div>
    </div>
    <span class="url">{{ card.url }}</span>
    <div class="card">
      <UiEmbedPlatformMedia
        v-if="showMedia"
        :src="card.image"
        :aspect="1.91"
        :placeholder="card.placeholder"
      />
      <div class="text">
        <span v-if="title" class="title">{{ title }}</span>
        <span class="host">{{ card.host }}</span>
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// LinkedIn's dark mode
.linkedin
  display flex
  flex-direction column
  gap 8px
  padding 14px 0 0
  overflow hidden
  border-radius 10px
  background-color #1b1f23
  font-family -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif

.header
  display flex
  align-items center
  gap 8px
  padding 0 16px

.names
  display flex
  flex-direction column

.name
  color rgba(255, 255, 255, .9)
  font-size 14px
  font-weight 600

.time
  color rgba(255, 255, 255, .6)
  font-size 12px

.url
  padding 0 16px
  color #71b7fb
  font-size 14px
  overflow-wrap anywhere

.card
  margin-top 4px

.text
  display flex
  flex-direction column
  gap 2px
  padding 10px 16px 12px
  background-color #293138

.title
  display -webkit-box
  overflow hidden
  color rgba(255, 255, 255, .9)
  font-size 14px
  font-weight 600
  -webkit-line-clamp 2
  -webkit-box-orient vertical

.host
  color rgba(255, 255, 255, .6)
  font-size 12px
</style>

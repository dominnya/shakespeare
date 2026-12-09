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
  <!-- Posts & Messenger: the image cropped wide above a grey box -->
  <div class="facebook">
    <div class="header">
      <UiAvatar
        :src="card.sender.avatar"
        :nickname="card.sender.name"
        :size="40"
      />
      <div class="names">
        <span class="name">{{ card.sender.name }}</span>
        <span class="time">Just now</span>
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
        <span class="host">{{ card.host }}</span>
        <span v-if="title" class="title">{{ title }}</span>
        <span v-if="embed.enabled && embed.description" class="description">
          {{ embed.description }}
        </span>
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// Facebook's dark mode
.facebook
  display flex
  flex-direction column
  gap 8px
  padding 14px 0 0
  overflow hidden
  border-radius 10px
  background-color #242526
  font-family "Segoe UI Historic", "Segoe UI", Helvetica, Arial, sans-serif

.header
  display flex
  align-items center
  gap 8px
  padding 0 16px

.names
  display flex
  flex-direction column

.name
  color #e4e6eb
  font-size 15px
  font-weight 600

.time
  color #b0b3b8
  font-size 13px

.url
  padding 0 16px
  color #4599ff
  font-size 15px
  overflow-wrap anywhere

.card
  margin-top 4px

.text
  display flex
  flex-direction column
  gap 2px
  padding 10px 16px 12px
  background-color #3a3b3c

.host
  color #b0b3b8
  font-size 13px
  text-transform uppercase

.title
  color #e4e6eb
  font-size 16px
  font-weight 600
  overflow hidden
  text-overflow ellipsis
  white-space nowrap

.description
  overflow hidden
  color #b0b3b8
  font-size 14px
  text-overflow ellipsis
  white-space nowrap
</style>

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
  <!-- External link cards: the image cropped wide, then the text -->
  <div class="bluesky">
    <UiAvatar
      :src="card.sender.avatar"
      :nickname="card.sender.name"
      :size="42"
    />
    <div class="post">
      <div class="meta">
        <span class="name">{{ card.sender.name }}</span>
        <span class="handle">· 1m</span>
      </div>
      <span class="url">{{ card.host }}/…</span>
      <div class="card">
        <UiEmbedPlatformMedia
          v-if="showMedia"
          :src="card.image"
          :aspect="1.91"
          :placeholder="card.placeholder"
        />
        <div class="text">
          <span v-if="title" class="title">{{ title }}</span>
          <span v-if="embed.enabled && embed.description" class="description">
            {{ embed.description }}
          </span>
          <span class="host">
            <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
              <path
                d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m6.9 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8 8 0 0 1 18.9 8M12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96M4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56A8 8 0 0 1 5.08 16m2.95-8H5.08a8 8 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.03 8M12 19.96A14 14 0 0 1 10.09 16h3.82A14 14 0 0 1 12 19.96M14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4m.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8 8 0 0 1-4.33 3.56M16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4z"
                fill="currentColor"
              />
            </svg>
            {{ card.host }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// Bluesky's dim theme
.bluesky
  display flex
  gap 10px
  padding 14px 16px
  border-radius 10px
  background-color #161e27
  font-family InterVariable, Inter, -apple-system, "Segoe UI", Roboto, sans-serif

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

.name
  color #f1f3f5
  font-size 15px
  font-weight 600

.handle
  color #8c9eb2
  font-size 15px

.url
  color #208bfe
  font-size 15px

.card
  overflow hidden
  max-width 420px
  margin-top 6px
  border 1px solid #2e4052
  border-radius 12px

.text
  display flex
  flex-direction column
  gap 3px
  padding 10px 12px 12px
  border-top 1px solid #2e4052

.title
  color #f1f3f5
  font-size 15px
  font-weight 600

.description
  display -webkit-box
  overflow hidden
  color #aebbc9
  font-size 13px
  -webkit-line-clamp 2
  -webkit-box-orient vertical

.host
  display flex
  align-items center
  gap 4px
  margin-top 3px
  padding-top 6px
  border-top 1px solid #2e4052
  color #8c9eb2
  font-size 12px
</style>

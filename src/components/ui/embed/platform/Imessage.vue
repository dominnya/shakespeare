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
const showMedia = computed(
  () => !card.direct || card.kind === "image" || !!card.video,
);
</script>
<template>
  <!-- Rich links: the image, or the video playing muted, above the title -->
  <div class="imessage">
    <div class="link">
      <UiEmbedPlatformMedia
        v-if="showMedia"
        class="image"
        :src="card.image"
        :aspect="card.aspect"
        :play="!!card.video"
        :placeholder="card.placeholder"
      />
      <div class="footer">
        <span v-if="title" class="title">{{ title }}</span>
        <span class="host">{{ card.host }}</span>
      </div>
    </div>
    <span class="delivered">Delivered</span>
  </div>
</template>
<style lang="stylus" scoped>
// Messages in dark mode, a sent message
.imessage
  display flex
  flex-direction column
  align-items flex-end
  gap 4px
  padding 16px
  border-radius 10px
  background-color #000
  font-family -apple-system, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif

.link
  overflow hidden
  width 100%
  max-width 300px
  border-radius 18px
  background-color #262628

.footer
  display flex
  flex-direction column
  gap 1px
  padding 9px 14px 10px

.title
  display -webkit-box
  overflow hidden
  color #fff
  font-size 14px
  font-weight 600
  -webkit-line-clamp 2
  -webkit-box-orient vertical

.host
  color #98989d
  font-size 13px

.delivered
  color #8e8e93
  font-size 11px
</style>

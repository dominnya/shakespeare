<script lang="ts" setup>
import type { PreviewCard } from "~/utils/previewCard";

const { card } = defineProps<{ card: PreviewCard }>();

const embed = computed(() => card.embed);
// Titles fall back to the page title, links to other files show none
const title = computed(() =>
  card.direct
    ? card.fileName
    : embed.value.enabled
      ? embed.value.title
      : embed.value.pageTitle,
);
const large = computed(
  () => !embed.value.enabled || embed.value.largeImage || !!card.video,
);
const showMedia = computed(() => !card.direct || card.kind === "image");
</script>
<template>
  <!-- Doesn't play videos; only small images show (the page sends those) -->
  <div class="whatsapp">
    <div class="bubble">
      <div class="card" :class="{ large }">
        <UiEmbedPlatformMedia
          v-if="showMedia"
          class="image"
          :src="card.image"
          :aspect="large ? card.aspect : 1"
          :square="!large"
          :placeholder="card.placeholder"
        />
        <div class="text">
          <span v-if="title" class="title">{{ title }}</span>
          <span v-if="embed.enabled && embed.description" class="description">
            {{ embed.description }}
          </span>
          <span class="host">{{ card.host }}</span>
        </div>
      </div>
      <span class="url">{{ card.url }}</span>
      <span class="time">
        12:00
        <svg viewBox="0 0 16 11" width="16" height="11" aria-hidden="true">
          <path
            d="M11.07.65 5.2 6.53 2.93 4.27 1.86 5.33 5.2 8.67l6.93-6.94zM14.14.65 8.27 6.53l-.6-.6-1.07 1.07 1.67 1.67 6.93-6.94z"
            fill="#53bdeb"
          />
        </svg>
      </span>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
// WhatsApp's dark theme, an outgoing message
.whatsapp
  display flex
  justify-content flex-end
  padding 16px
  border-radius 10px
  background-color #0b141a
  font-family "Segoe UI", Helvetica, Arial, sans-serif

.bubble
  display flex
  flex-direction column
  gap 6px
  max-width 340px
  padding 4px 4px 6px
  border-radius 8px 0 8px 8px
  background-color #005c4b

.card
  display flex
  overflow hidden
  border-radius 6px
  background-color #025144

  .image
    flex-shrink 0
    width 84px

  .text
    display flex
    flex-direction column
    gap 2px
    min-width 0
    padding 8px 10px

  &.large
    flex-direction column

    .image
      width 100%

.title
  color #e9edef
  font-size 14px
  font-weight 600
  overflow hidden
  text-overflow ellipsis
  white-space nowrap

.description
  display -webkit-box
  overflow hidden
  color #aebac1
  font-size 13px
  -webkit-line-clamp 2
  -webkit-box-orient vertical

.host
  color #8696a0
  font-size 12px

.url
  padding 0 5px
  color #53bdeb
  font-size 14px
  overflow-wrap anywhere

.time
  display flex
  align-items center
  gap 3px
  align-self flex-end
  padding 0 5px
  color rgba(233, 237, 239, .6)
  font-size 11px
</style>

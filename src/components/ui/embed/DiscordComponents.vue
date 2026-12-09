<script lang="ts" setup>
import type { DiscordComponent, DiscordPayload } from "#shared/utils/discord";

const { payload, media, video, poster, duration, placeholder } = defineProps<{
  payload: DiscordPayload;
  /** Maps URLs in the payload to ones that load in the preview */
  media: (url: string) => string;
  /** URL of the upload's video: drawn as its poster with a play button */
  video: string | null;
  poster: string | null;
  duration?: string;
  placeholder: string;
}>();

const color = computed(
  () => `#${payload.component.accent_color.toString(16).padStart(6, "0")}`,
);

function image(url: string) {
  return url === video ? poster : media(url);
}

type Gallery = Extract<DiscordComponent, { type: 12 }>;
const galleryItem = (component: Gallery) => component.items[0];
</script>
<template>
  <!-- eslint-disable vue/no-v-html -- discordMarkdown escapes everything -->
  <div class="container" :style="{ borderLeftColor: color }">
    <template
      v-for="(component, index) in payload.component.components"
      :key="index"
    >
      <div
        v-if="component.type === 10"
        class="text"
        v-html="discordMarkdown(component.content)"
      />

      <div v-else-if="component.type === 9" class="section">
        <div class="section-text">
          <div
            v-for="(text, textIndex) in component.components"
            :key="textIndex"
            class="text"
            v-html="discordMarkdown(text.content)"
          />
        </div>
        <UiEmbedPlatformMedia
          v-if="component.accessory.type === 11"
          class="thumbnail"
          :src="image(component.accessory.media.url)"
          square
          :placeholder="placeholder"
        />
        <a
          v-else
          class="button"
          :href="component.accessory.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ component.accessory.label }}
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path
              d="M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42 9.3-9.29H14zM5 5h6v2H7v10h10v-4h2v6H5z"
              fill="currentColor"
            />
          </svg>
        </a>
      </div>

      <div
        v-else-if="component.type === 12 && galleryItem(component)"
        class="gallery"
        :class="{ spoiler: galleryItem(component)?.spoiler }"
      >
        <UiEmbedPlatformMedia
          :src="image(galleryItem(component)?.media.url ?? '')"
          :play="galleryItem(component)?.media.url === video"
          :duration="
            galleryItem(component)?.media.url === video ? duration : ''
          "
          :placeholder="placeholder"
        />
        <span v-if="galleryItem(component)?.spoiler" class="spoiler-label"
          >Spoiler</span
        >
      </div>

      <hr
        v-else-if="component.type === 14"
        class="separator"
        :class="{
          invisible: !component.divider,
          large: component.spacing === 2,
        }"
      />

      <div v-else-if="component.type === 1" class="buttons">
        <a
          v-for="(button, buttonIndex) in component.components"
          :key="buttonIndex"
          class="button"
          :href="button.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ button.label }}
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path
              d="M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42 9.3-9.29H14zM5 5h6v2H7v10h10v-4h2v6H5z"
              fill="currentColor"
            />
          </svg>
        </a>
      </div>
    </template>
  </div>
</template>
<style lang="stylus" scoped>
// Discord's dark theme
.container
  display flex
  flex-direction column
  gap 8px
  max-width 440px
  margin-top 4px
  padding 14px 16px
  border 1px solid #3a3b41
  border-left 4px solid
  border-radius 8px
  background-color #393a41

.text
  color #dbdee1
  font-size 15px
  line-height 1.375
  overflow-wrap anywhere

  :deep(p)
    margin 0

  :deep(p.gap)
    height 6px

  :deep(h1), :deep(h2), :deep(h3)
    margin 4px 0 2px
    color #f2f3f5
    line-height 1.25

  :deep(h1)
    font-size 24px

  :deep(h2)
    font-size 20px

  :deep(h3)
    font-size 16px

  :deep(small)
    display block
    color #949ba4
    font-size 12px

  :deep(blockquote)
    margin 0
    padding-left 10px
    border-left 4px solid #4e5058

  :deep(ul)
    margin 0
    padding-left 22px

  :deep(code)
    padding 0 3px
    border-radius 4px
    background-color #2b2d31
    font-family Consolas, "Andale Mono WT", monospace
    font-size 85%

  :deep(pre)
    margin 4px 0
    padding 8px
    border 1px solid #232428
    border-radius 4px
    background-color #2b2d31
    white-space pre-wrap

    code
      padding 0
      background none

  :deep(a)
    color #00a8fc
    text-decoration none

  :deep(strong)
    color #f2f3f5

  :deep(.spoiler)
    border-radius 3px
    background-color #1e1f22
    color transparent

.section
  display flex
  gap 12px
  align-items flex-start

  .section-text
    display flex
    flex-direction column
    gap 4px
    flex 1
    min-width 0

  .thumbnail
    flex-shrink 0
    width 85px
    border-radius 8px

  .button
    flex-shrink 0
    align-self center

.gallery
  position relative
  overflow hidden
  border-radius 8px

  &.spoiler :deep(img), &.spoiler :deep(.placeholder)
    filter blur(36px)

  .spoiler-label
    position absolute
    top 50%
    left 50%
    padding 6px 12px
    border-radius 20px
    background-color rgba(0, 0, 0, .7)
    color #fff
    font-size 13px
    font-weight 600
    letter-spacing .5px
    text-transform uppercase
    transform translate(-50%, -50%)

.separator
  width 100%
  height 1px
  margin 2px 0
  border none
  background-color #4e5058

  &.large
    margin 10px 0

  &.invisible
    background-color transparent

.buttons
  display flex
  flex-wrap wrap
  gap 8px

.button
  display inline-flex
  align-items center
  gap 6px
  height 32px
  padding 0 14px
  border-radius 8px
  background-color #4e5058
  color #fff
  font-size 14px
  font-weight 500
  text-decoration none
  white-space nowrap

  &:hover
    background-color #6d6f78
</style>

<script lang="ts" setup>
import type { ResolvedEmbed } from "#shared/utils/embed";

const { embed, url, image, avatar, name } = defineProps<{
  embed: ResolvedEmbed;
  /** Link being shared */
  url: string;
  /** Preview image, a placeholder is drawn without one */
  image: string | null;
  avatar: string | null;
  /** Name of the person sharing the link */
  name: string;
}>();

const platform = ref<"discord" | "telegram">("discord");
const host = computed(() => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
});
</script>
<template>
  <div class="preview">
    <div class="toolbar">
      <span class="caption">Preview</span>
      <UiSegmented
        v-model="platform"
        label="Preview platform"
        :options="[
          { label: 'Discord', value: 'discord' },
          { label: 'Telegram', value: 'telegram' },
        ]"
      />
    </div>

    <!-- Discord: provider & author come from oEmbed, colour from theme-color -->
    <div v-if="platform === 'discord'" class="discord">
      <UiAvatar :src="avatar" :nickname="name" :size="40" />
      <div class="message">
        <div class="meta">
          <span class="name">{{ name }}</span>
          <span class="time">Today at 12:00</span>
        </div>
        <span class="url">{{ url }}</span>
        <div
          v-if="embed.enabled"
          class="embed"
          :class="{ thumbnail: !embed.largeImage }"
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
          <img v-if="image" :src="image" alt="" class="image" />
          <div v-else class="image placeholder">Your image</div>
        </div>
        <template v-else>
          <img v-if="image" :src="image" alt="" class="bare" />
          <div v-else class="bare placeholder">Your image</div>
        </template>
      </div>
    </div>

    <!-- Telegram: site name, title, description & image from Open Graph -->
    <div v-else class="telegram">
      <div class="bubble">
        <span class="url">{{ url }}</span>
        <div
          class="card"
          :class="{ thumbnail: embed.enabled && !embed.largeImage }"
        >
          <div class="text">
            <span class="site">{{
              (embed.enabled && embed.siteName) || host
            }}</span>
            <span v-if="embed.enabled && embed.title" class="title">{{
              embed.title
            }}</span>
            <span v-if="embed.enabled && embed.description" class="description">
              {{ embed.description }}
            </span>
          </div>
          <img v-if="image" :src="image" alt="" class="image" />
          <div v-else class="image placeholder">Your image</div>
        </div>
        <span class="time">12:00</span>
      </div>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
.preview
  display flex
  flex-direction column
  gap ss-md-12
  min-width 0

.toolbar
  display flex
  align-items center
  justify-content space-between
  gap ss-sm-10

  .caption
    font-size fs-md-14
    color cs-dimmed

.placeholder
  display flex
  align-items center
  justify-content center
  aspect-ratio 16 / 9
  background linear-gradient(135deg, #4a4a4a, #2f2f2f)
  color rgba(255, 255, 255, .5)
  font-size fs-md-14

// Discord's dark theme
.discord
  display flex
  gap ss-md-16
  padding ss-md-16
  border-radius rs-lg-10
  background-color #313338
  font-family "gg sans", "Noto Sans", "Helvetica Neue", Helvetica, Arial, sans-serif

  .message
    display flex
    flex-direction column
    gap ss-xs-3
    min-width 0
    flex 1

  .meta
    display flex
    align-items baseline
    gap ss-sm-7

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
    gap ss-sm-10
    max-width 432px
    margin-top ss-xs-3
    padding ss-sm-10 ss-md-16 ss-md-16 ss-md-12
    border-left 4px solid
    border-radius 4px
    background-color #2b2d31

    .text
      display flex
      flex-direction column
      gap ss-xs-5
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
      width 100%
      border-radius 4px
      object-fit cover

    &.thumbnail
      grid-template-columns 1fr 80px

      .image
        width 80px
        height 80px
        aspect-ratio 1

  .bare
    max-width 400px
    margin-top ss-xs-3
    border-radius 8px

// Telegram's night theme
.telegram
  padding ss-md-16
  border-radius rs-lg-10
  background-color #0e1621
  font-family -apple-system, "Segoe UI", Roboto, sans-serif

  .bubble
    display flex
    flex-direction column
    gap ss-xs-5
    max-width 380px
    padding ss-sm-7 ss-sm-10
    border-radius 12px 12px 12px 4px
    background-color #182533

  .url
    color #6ab3f3
    font-size 14px
    overflow-wrap anywhere

  .card
    display grid
    gap ss-xs-5
    padding-left ss-sm-10
    border-left 2px solid #6ab3f3

    .text
      display flex
      flex-direction column
      gap ss-xxs-2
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
      width 100%
      margin-top ss-xs-3
      border-radius 6px
      object-fit cover

    &.thumbnail
      grid-template-columns 1fr 56px

      .image
        width 56px
        height 56px
        margin-top 0
        aspect-ratio 1

  .time
    align-self flex-end
    color #6d7f8f
    font-size 12px
</style>

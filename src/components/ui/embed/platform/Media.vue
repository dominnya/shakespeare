<script lang="ts" setup>
const {
  src,
  aspect = 16 / 9,
  square = false,
  play = false,
  duration = "",
  placeholder = "Preview",
} = defineProps<{
  /** Image URL, a placeholder is drawn without one */
  src: string | null;
  /** Width / height */
  aspect?: number;
  /** Cropped to a square, like small thumbnails */
  square?: boolean;
  /** Draws a play button: the platform plays the video inline */
  play?: boolean;
  duration?: string;
  placeholder?: string;
}>();
</script>
<template>
  <div
    class="media"
    :class="{ playable: play }"
    :style="{ aspectRatio: square ? 1 : aspect }"
  >
    <img v-if="src" :src="src" alt="" loading="lazy" />
    <span v-else class="placeholder">{{ placeholder }}</span>
    <span v-if="play" class="play" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20">
        <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
      </svg>
    </span>
    <span v-if="duration" class="duration">{{ duration }}</span>
  </div>
</template>
<style lang="stylus" scoped>
.media
  position relative
  display block
  width 100%
  overflow hidden
  background-color #1f1f1f

  img
    display block
    width 100%
    height 100%
    object-fit cover

.placeholder
  display flex
  align-items center
  justify-content center
  width 100%
  height 100%
  padding ss-xs-5
  background linear-gradient(135deg, #4a4a4a, #2f2f2f)
  color rgba(255, 255, 255, .55)
  font-size 13px
  text-align center

// The label moves below the play button
.playable .placeholder
  align-items flex-end
  padding-bottom ss-sm-10

.play
  position absolute
  top 50%
  left 50%
  display flex
  align-items center
  justify-content center
  width 44px
  height 44px
  margin -22px 0 0 -22px
  border-radius 50%
  background-color rgba(0, 0, 0, .6)
  color #fff

.duration
  position absolute
  left 6px
  bottom 6px
  padding 1px 6px
  border-radius 4px
  background-color rgba(0, 0, 0, .65)
  color #fff
  font-size 11px
  font-variant-numeric tabular-nums
</style>

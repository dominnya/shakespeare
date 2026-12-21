<script lang="ts" setup>
// Video.js 10 parts: headless custom elements for state, input & a11y,
// the look is ours. Each import registers the element of the same name.
import "@videojs/html/video/player";
import "@videojs/html/audio/player";
import "@videojs/html/ui/container";
import "@videojs/html/ui/controls";
import "@videojs/html/ui/controls-content";
import "@videojs/html/ui/play-button";
import "@videojs/html/ui/mute-button";
import "@videojs/html/ui/volume-slider";
import "@videojs/html/ui/time-slider";
import "@videojs/html/ui/slider-track";
import "@videojs/html/ui/slider-buffer";
import "@videojs/html/ui/slider-fill";
import "@videojs/html/ui/slider-thumb";
import "@videojs/html/ui/slider-preview";
import "@videojs/html/ui/slider-value";
import "@videojs/html/ui/time";
import "@videojs/html/ui/playback-rate-button";
import "@videojs/html/ui/pip-button";
import "@videojs/html/ui/fullscreen-button";
import "@videojs/html/ui/buffering-indicator";
import "@videojs/html/ui/gesture";
import "@videojs/html/ui/hotkey";
import "@videojs/html/ui/error-dialog";
import "@videojs/html/ui/dialog-popup";
import "@videojs/html/ui/dialog-title";
import "@videojs/html/ui/dialog-description";
import {
  PhArrowCounterClockwise,
  PhCornersIn,
  PhCornersOut,
  PhPause,
  PhPictureInPicture,
  PhPlay,
  PhSpeakerHigh,
  PhSpeakerLow,
  PhSpeakerX,
  PhWarningCircle,
} from "@phosphor-icons/vue/compact";

const { kind, src, poster, ratio } = defineProps<{
  kind: "video" | "audio";
  /** URL of the raw upload */
  src: string;
  /** Still frame shown before a video plays */
  poster?: string | null;
  /** Width / height of a video, reserves its space before it loads */
  ratio?: number;
}>();

// While the player has focus, as on YouTube
const hotkeys = computed(() => [
  { keys: "Space", action: "togglePaused" },
  { keys: "k", action: "togglePaused" },
  { keys: "m", action: "toggleMuted" },
  { keys: "ArrowLeft", action: "seekStep", value: -5 },
  { keys: "ArrowRight", action: "seekStep", value: 5 },
  // Down steps volume the other way by itself
  { keys: "ArrowUp", action: "volumeStep" },
  { keys: "ArrowDown", action: "volumeStep" },
  { keys: "0-9", action: "seekToPercent" },
  ...(kind === "video" ? [{ keys: "f", action: "toggleFullscreen" }] : []),
]);
</script>
<template>
  <component :is="`${kind}-player`">
    <media-container class="player" :class="kind">
      <template v-if="kind === 'video'">
        <video
          :src="src"
          :poster="poster ?? undefined"
          :style="{ aspectRatio: ratio }"
          preload="metadata"
          playsinline
        />
        <!-- As in the packaged skins: touch taps reveal the controls -->
        <media-gesture type="tap" pointer="mouse" action="togglePaused" />
        <media-gesture type="tap" pointer="touch" action="toggleControls" />
        <media-gesture type="doubletap" region="left" action="seekStep" />
        <media-gesture
          type="doubletap"
          region="center"
          action="toggleFullscreen"
        />
        <media-gesture type="doubletap" region="right" action="seekStep" />
        <media-buffering-indicator class="center buffering">
          <UiLoader :size="36" color="var(--cs-primary)" />
        </media-buffering-indicator>
      </template>
      <audio v-else :src="src" preload="metadata" />

      <media-controls :visibility="kind === 'audio' ? 'always' : 'auto'">
        <media-controls-content class="controls">
          <!-- Fades rather than unmounts, so it keeps focus once playing -->
          <media-play-button v-if="kind === 'video'" class="center start">
            <PhPlay :size="28" weight="fill" />
          </media-play-button>
          <media-time-slider class="slider timeline">
            <media-slider-track class="track">
              <media-slider-buffer class="buffer" />
              <media-slider-fill class="fill" />
            </media-slider-track>
            <media-slider-thumb class="thumb" />
            <media-slider-preview class="preview">
              <media-slider-value type="pointer" />
            </media-slider-preview>
          </media-time-slider>

          <div class="bar">
            <!-- Buttons hold an icon per state, CSS shows the current one -->
            <media-play-button class="button play">
              <PhPlay class="paused" weight="fill" />
              <PhPause class="playing" weight="fill" />
              <PhArrowCounterClockwise class="ended" weight="bold" />
            </media-play-button>
            <div class="volume">
              <media-mute-button class="button mute">
                <PhSpeakerHigh class="high" weight="fill" />
                <PhSpeakerLow class="low" weight="fill" />
                <PhSpeakerX class="off" weight="fill" />
              </media-mute-button>
              <media-volume-slider class="slider">
                <media-slider-track class="track">
                  <media-slider-fill class="fill" />
                </media-slider-track>
                <media-slider-thumb class="thumb" />
              </media-volume-slider>
            </div>
            <span class="time">
              <media-time type="current" />
              <span aria-hidden="true">/</span>
              <media-time type="duration" />
            </span>
            <media-playback-rate-button class="button rate" />
            <template v-if="kind === 'video'">
              <media-pip-button class="button">
                <PhPictureInPicture weight="fill" />
              </media-pip-button>
              <media-fullscreen-button class="button fullscreen">
                <PhCornersOut class="enter" weight="bold" />
                <PhCornersIn class="exit" weight="bold" />
              </media-fullscreen-button>
            </template>
          </div>
        </media-controls-content>
      </media-controls>

      <media-hotkey
        v-for="hotkey in hotkeys"
        :key="hotkey.keys"
        v-bind="hotkey"
      />

      <!-- Uploads come in any format, not all of them play in browsers -->
      <media-error-dialog>
        <media-dialog-popup class="error">
          <PhWarningCircle :size="24" weight="fill" class="icon" />
          <media-dialog-title class="title">
            Can't play this {{ kind }}
          </media-dialog-title>
          <media-dialog-description class="description" />
          <a :href="src" download class="download">Download it instead</a>
        </media-dialog-popup>
      </media-error-dialog>
    </media-container>
  </component>
</template>
<style lang="stylus" scoped>
video-player, audio-player, media-controls, media-error-dialog
  display contents

.player
  position relative
  display flex
  flex-direction column
  width 100%
  border-radius rs-md-6
  color cs-primary
  outline none

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

  // Elements hide what the media can't do (volume on iOS, PiP, ...)
  [hidden]
    display none !important

// Video: controls float over the picture and fade while it plays
.video
  overflow hidden
  background-color black

  video
    display block
    width 100%
    max-height 80vh

  &:fullscreen video
    height 100%
    max-height none

  // Covers the picture, clicks between the controls reach the video
  .controls
    position absolute
    inset 0
    justify-content flex-end
    background linear-gradient(to top, translucent(cs-overlay, 75%), transparent 50%)
    pointer-events none
    transition opacity .25s ease

    > *
      pointer-events auto

    &:not([data-visible]):not(:has(:focus-visible))
      opacity 0

      > *
        pointer-events none

// Audio: the controls are the player
.audio
  border 1px solid cs-outline
  color cs-secondary

.center
  position absolute
  top 50%
  left 50%
  transform translate(-50%, -50%)

.buffering:not([data-visible])
  display none

.start
  display flex
  align-items center
  justify-content center
  width 64px
  height 64px
  border-radius rs-circle
  background-color translucent(cs-background, 70%)
  backdrop-filter blur(8px)
  cursor pointer
  transition transform .2s ease, background-color .2s ease, opacity .2s ease

  &:hover, &:focus-visible
    transform translate(-50%, -50%) scale(1.08)
    background-color cs-background

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

  &:defined:not([data-paused]):not(:focus-visible)
    opacity 0
    pointer-events none

.controls
  display flex
  flex-direction column
  gap ss-xs-3
  padding ss-sm-7 ss-sm-10

.bar
  display flex
  align-items center
  gap ss-xxs-2

.button
  display flex
  align-items center
  justify-content center
  width 34px
  height 34px
  border-radius rs-md-6
  cursor pointer
  transition background-color .2s ease, color .2s ease

  &:hover
    background-color translucent(cs-primary, 12%)
    color cs-primary

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset -2px

  svg
    display none
    width 20px
    height 20px

// The first icon is the fallback until the element loads
.play
  &:not(:defined), &[data-paused]:not([data-ended])
    .paused
      display block

  &:defined:not([data-paused]) .playing, &[data-ended] .ended
    display block

.mute
  &:not([data-muted]):not([data-volume-level=low]) .high
  &[data-volume-level=low]:not([data-muted]) .low
  &[data-muted] .off
    display block

.fullscreen
  &:not([data-fullscreen]) .enter, &[data-fullscreen] .exit
    display block

.button:not(.play, .mute, .fullscreen) svg
  display block

.rate
  width auto
  min-width 40px
  font-size fs-md-14
  font-variant-numeric tabular-nums

  &::after
    content attr(data-rate) "×"

.time
  display flex
  gap ss-xs-3
  margin 0 auto 0 ss-xs-5
  font-size fs-md-14
  font-variant-numeric tabular-nums
  white-space nowrap
  color cs-secondary

// Sliders: the elements set `--media-slider-*` percentages
.slider
  position relative
  display flex
  align-items center
  height 18px
  cursor pointer

  &[data-interactive] .track
    height 6px

  &[data-interactive] .thumb, .thumb:focus-visible
    transform translateX(-50%) scale(1)

.timeline
  margin 0 ss-xs-5

.track
  position relative
  width 100%
  height 4px
  border-radius 3px
  background-color translucent(cs-primary, 20%)
  overflow hidden
  transition height .15s ease

.buffer, .fill
  position absolute
  inset 0 auto 0 0

.buffer
  width var(--media-slider-buffer)
  background-color translucent(cs-primary, 25%)

.fill
  width var(--media-slider-fill)
  background-color cs-primary

.thumb
  position absolute
  left var(--media-slider-fill)
  width 12px
  height 12px
  border-radius rs-circle
  background-color cs-primary
  transform translateX(-50%) scale(0)
  transition transform .15s ease

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

.preview
  bottom calc(100% + 4px)
  padding ss-xxs-2 ss-sm-7
  border 1px solid cs-outline
  border-radius rs-sm-4
  background-color cs-background
  font-size fs-md-14
  font-variant-numeric tabular-nums
  color cs-primary
  opacity 0
  transition opacity .15s ease

.slider[data-pointing] .preview
  opacity 1

// Volume opens beside its button
.volume
  display flex
  align-items center

  .slider
    width 0
    opacity 0
    transition width .2s ease, opacity .2s ease, margin .2s ease

  &:hover .slider, &:focus-within .slider
    width 64px
    margin 0 ss-sm-10 0 ss-xs-5
    opacity 1

.error
  display flex
  flex-direction column
  align-items center
  justify-content center
  gap ss-xs-5
  padding ss-md-15
  text-align center
  background-color translucent(cs-background, 92%)

  &:not([data-open])
    display none

  .video &
    position absolute
    inset 0

  .icon
    color cs-danger

  .title
    color cs-primary

  .description
    font-size fs-md-14
    color cs-dimmed

  .download
    font-size fs-md-14
    color cs-secondary
    text-underline-offset 3px

    &:hover
      color cs-primary
</style>

<script lang="ts" setup>
import { PhCamera } from "@phosphor-icons/vue/compact";

/**
 * An avatar that's also the control to change it: click it to pick an
 * image, which previews before it's saved.
 */
const {
  id,
  src,
  nickname,
  size = 150,
  busy,
} = defineProps<{
  id?: string;
  /** The avatar shown while no file is picked */
  src?: string | null;
  nickname?: string | null;
  size?: number;
  /** Shows a spinner over the preview and blocks picking another file */
  busy?: boolean;
}>();

const file = defineModel<File | null>({ default: null });
const input = ref<HTMLInputElement | null>(null);
const preview = ref<string | null>(null);

// The picked file shows through a temporary blob URL, released as soon as
// the file changes or the picker goes away
watch(file, (picked, _, onCleanup) => {
  if (!picked) {
    preview.value = null;
    // Lets the same file be picked again after a reset
    if (input.value) input.value.value = "";
    return;
  }
  const url = URL.createObjectURL(picked);
  preview.value = url;
  onCleanup(() => URL.revokeObjectURL(url));
});

const action = computed(() => (src || file.value ? "Change" : "Add avatar"));

function onChange(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
}
</script>
<template>
  <label
    class="avatar-picker"
    :class="{ busy }"
    :style="{ width: `${size}px` }"
  >
    <input
      :id="id"
      ref="input"
      type="file"
      accept="image/*"
      name="avatar"
      :aria-label="`${action} avatar`"
      :disabled="busy"
      @change="onChange"
    />
    <UiAvatar :src="preview ?? src" :nickname="nickname" :size="size" />
    <span v-if="busy" class="overlay" role="status" aria-label="Saving avatar">
      <UiLoader :size="32" color="var(--cs-primary)" />
    </span>
    <span v-else class="overlay" aria-hidden="true">
      <PhCamera :size="28" weight="fill" />
      <span class="action">{{ action }}</span>
    </span>
  </label>
</template>
<style lang="stylus" scoped>
.avatar-picker
  position relative
  display block
  flex-shrink 0
  aspect-ratio 1
  border-radius rs-circle
  overflow hidden
  cursor pointer

  // Focusable for the keyboard, but the avatar is what shows
  input
    position absolute
    width 1px
    height 1px
    opacity 0
    pointer-events none

  &:has(input:focus-visible)
    outline 2px solid cs-primary
    outline-offset 3px

  &.busy
    cursor progress

.overlay
  position absolute
  inset 0

  display flex
  flex-direction column
  align-items center
  justify-content center
  gap ss-xs-5

  background-color rgba(0, 0, 0, .55)
  color cs-primary
  font-size fs-md-14

  opacity 0
  transition opacity .2s ease

.avatar-picker:hover .overlay,
.avatar-picker:has(input:focus-visible) .overlay,
.avatar-picker.busy .overlay
  opacity 1

// Touch screens can't hover: a small camera badge marks the avatar instead
@media (hover: none)
  .avatar-picker:not(.busy) .overlay
    inset auto
    bottom 8%
    left 50%
    transform translateX(-50%)
    width 36px
    height 36px
    border-radius rs-circle
    opacity 1

    svg
      width 20px
      height 20px

    .action
      display none
</style>

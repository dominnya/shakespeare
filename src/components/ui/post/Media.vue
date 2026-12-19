<script lang="ts" setup>
import {
  PhFile,
  PhFileAudio,
  PhFileCode,
  PhFileDoc,
  PhFileImage,
  PhFilePdf,
  PhFilePpt,
  PhFileText,
  PhFileVideo,
  PhFileXls,
  PhFileZip,
  PhPlayCircle,
} from "@phosphor-icons/vue/compact";

import type { FileCategory } from "#shared/utils/media";
import type { Component } from "vue";

const {
  src,
  mimetype = "image/png",
  extension = "",
  name,
  size,
  width,
  height,
  preview = false,
  poster,
} = defineProps<{
  /** URL of the raw upload */
  src: string;
  mimetype?: string;
  extension?: string;
  /** Name shown on file cards */
  name?: string | null;
  size?: number | null;
  /** Known pixel dimensions reserve space before the media loads */
  width?: number | null;
  height?: number | null;
  /** Feed thumbnails: no playback controls, shortened text, cropped extremes */
  preview?: boolean;
  /** Still frame shown before a video plays */
  poster?: string | null;
}>();

const kind = computed(() => getMediaKind(mimetype));
const file = computed(() => describeFile(mimetype, extension));

const icons: Record<FileCategory, Component> = {
  image: PhFileImage,
  video: PhFileVideo,
  audio: PhFileAudio,
  pdf: PhFilePdf,
  archive: PhFileZip,
  document: PhFileDoc,
  spreadsheet: PhFileXls,
  presentation: PhFilePpt,
  code: PhFileCode,
  text: PhFileText,
  file: PhFile,
};

const aspect = computed(() => {
  if (!width || !height) return undefined;
  return {
    aspectRatio: preview ? previewAspect(width, height) : width / height,
  };
});

// Text is fetched on the client, previews only read the first few KB
const text = ref<string | null>(null);
const textLimit = computed(() => (preview ? 2_048 : 262_144));

async function loadText() {
  try {
    const response = await fetch(src, {
      headers: { Range: `bytes=0-${textLimit.value - 1}` },
    });
    if (!response.ok) throw new Error(response.statusText);
    text.value = await response.text();
  } catch {
    text.value = "Couldn't load the file contents.";
  }
}

onMounted(() => {
  if (kind.value === "text") loadText();
});

const viewing = ref(false);

const truncated = computed(
  () => text.value !== null && size != null && size > textLimit.value,
);
</script>
<template>
  <template v-if="kind === 'image'">
    <img
      :src="src"
      :alt="name ?? ''"
      :width="width ?? undefined"
      :height="height ?? undefined"
      :style="aspect"
      class="media image"
      :class="{ preview }"
      :role="preview ? undefined : 'button'"
      :tabindex="preview ? undefined : 0"
      loading="lazy"
      decoding="async"
      @click="viewing = !preview"
      @keydown.enter.space.prevent="viewing = !preview"
    />
    <UiOverlayViewer
      v-if="!preview"
      :show="viewing"
      :src="src"
      :name="name"
      @close="viewing = false"
    />
  </template>
  <div v-else-if="kind === 'video'" class="media video-wrapper">
    <!-- Without a poster, previews show the frame at 0.1 s instead -->
    <video
      :src="preview && !poster ? `${src}#t=0.1` : src"
      :poster="poster ?? undefined"
      :controls="!preview"
      :muted="preview"
      :style="aspect"
      :preload="preview && poster ? 'none' : 'metadata'"
      playsinline
      class="video"
      :class="{ preview }"
    />
    <PhPlayCircle v-if="preview" :size="56" weight="fill" class="play" />
  </div>
  <audio
    v-else-if="kind === 'audio'"
    :src="src"
    :controls="!preview"
    preload="metadata"
    class="audio"
  />
  <div v-else-if="kind === 'text'" class="media text" :class="{ preview }">
    <pre>{{ text ?? "Loading…" }}</pre>
    <span v-if="truncated && !preview" class="truncated">
      Showing the first {{ formatBytes(textLimit) }} ·
      <a :href="src" target="_blank" rel="noopener">open the full file</a>
    </span>
  </div>
  <div v-else class="media file">
    <component
      :is="icons[file.category]"
      :size="40"
      weight="fill"
      class="file-icon"
    />
    <div class="file-info">
      <span class="file-name" :title="name ?? undefined">{{
        name || "Untitled file"
      }}</span>
      <span class="file-meta">
        {{ file.label
        }}<template v-if="size"> · {{ formatBytes(size) }}</template>
      </span>
    </div>
  </div>
</template>
<style lang="stylus" scoped>
.media
  width 100%
  border-radius rs-md-6
  background-color cs-outline
  overflow hidden

.image
  display block
  height auto
  max-height 80vh
  object-fit contain

  &.preview
    max-height none
    object-fit cover

  &[role=button]
    cursor zoom-in

    &:focus-visible
      outline 2px solid cs-dimmed
      outline-offset 2px

.video-wrapper
  position relative
  display flex

  .video
    width 100%
    max-height 80vh
    background-color black

    &.preview
      max-height none
      object-fit cover

  .play
    position absolute
    top 50%
    left 50%
    transform translate(-50%, -50%)
    color rgba(255, 255, 255, .85)
    pointer-events none
    filter drop-shadow(0 2px 6px rgba(0, 0, 0, .5))

.audio
  display block
  width 100%

.text
  pre
    margin 0
    padding ss-md-12 ss-md-15
    max-height 70vh
    overflow auto

    font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
    font-size fs-md-14
    line-height 1.5
    color cs-secondary
    white-space pre-wrap
    overflow-wrap anywhere

  &.preview pre
    max-height 200px
    overflow hidden
    mask-image linear-gradient(to bottom, black 60%, transparent)

  .truncated
    display block
    padding ss-sm-7 ss-md-15
    border-top 1px solid cs-background
    font-size fs-md-14
    color cs-dimmed

    a
      color cs-secondary

.file
  display flex
  align-items center
  gap ss-md-12
  padding ss-md-16

  .file-icon
    flex-shrink 0
    color cs-dimmed

  .file-info
    display flex
    flex-direction column
    gap ss-xxs-2
    flex 1
    min-width 0

  .file-name,
  .file-meta
    overflow hidden
    text-overflow ellipsis
    white-space nowrap

  .file-name
    color cs-primary
    font-size fs-md-16

  .file-meta
    color cs-dimmed
    font-size fs-md-14
</style>

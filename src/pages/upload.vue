<script lang="ts" setup>
import {
  PhCheck,
  PhCloudArrowUp,
  PhCopy,
  PhWarningCircle,
} from "@phosphor-icons/vue/compact";

useHead({
  title: "Upload",
});

interface Item {
  id: number;
  name: string;
  size: number;
  progress: number;
  status: "uploading" | "done" | "error";
  url?: string;
  path?: string;
  error?: string;
  copied?: boolean;
}

// Same link style & preview settings as the ShareX config
const { params: uploadParams } = useUploaderSettings();

const items = ref<Item[]>([]);
const dragging = ref(false);
const picker = ref<HTMLInputElement | null>(null);
let nextId = 0;

async function upload(files: Iterable<File>) {
  // Sequential uploads keep progress meaningful and the server unflooded
  for (const file of files) {
    const item = reactive<Item>({
      id: nextId++,
      name: file.name || "Pasted file",
      size: file.size,
      progress: 0,
      status: "uploading",
    });
    items.value.unshift(item);

    try {
      item.url = await uploadFile(file, {
        params: uploadParams.value,
        onProgress: progress => (item.progress = progress),
      });
      item.path = new URL(item.url).pathname;
      item.status = "done";
    } catch (cause) {
      item.error = errorMessage(cause);
      item.status = "error";
    }
  }
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) upload([...input.files]);
  input.value = "";
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  if (event.dataTransfer?.files.length) upload([...event.dataTransfer.files]);
}

function onPaste(event: ClipboardEvent) {
  const files = [...(event.clipboardData?.files ?? [])];
  if (files.length) upload(files);
}

onMounted(() => window.addEventListener("paste", onPaste));
onBeforeUnmount(() => window.removeEventListener("paste", onPaste));

async function copy(item: Item) {
  if (!item.url) return;
  await navigator.clipboard.writeText(item.url);
  item.copied = true;
  setTimeout(() => (item.copied = false), 1500);
}
</script>
<template>
  <div class="upload">
    <button
      type="button"
      class="dropzone"
      :class="{ dragging }"
      @click="picker?.click()"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <PhCloudArrowUp :size="48" weight="fill" class="icon" />
      <span class="title">Drop files here or click to browse</span>
      <span class="hint">You can also paste from the clipboard</span>
    </button>
    <input ref="picker" type="file" multiple hidden @change="onPick" />

    <ul v-if="items.length" class="items">
      <li v-for="item in items" :key="item.id" class="item">
        <div class="meta">
          <span class="name">{{ item.name }}</span>
          <span class="details">
            <template v-if="item.status === 'uploading'">
              {{ Math.round(item.progress * 100) }}% of
              {{ formatBytes(item.size) }}
            </template>
            <template v-else-if="item.status === 'error'">
              <PhWarningCircle :size="14" weight="fill" class="error-icon" />
              {{ item.error }}
            </template>
            <NuxtLink v-else :to="item.path" class="link">
              {{ item.url }}
            </NuxtLink>
          </span>
          <div v-if="item.status === 'uploading'" class="bar">
            <div class="fill" :style="{ width: `${item.progress * 100}%` }" />
          </div>
        </div>
        <UiButton
          v-if="item.status === 'done'"
          variant="secondary"
          type="button"
          :aria-label="`Copy link to ${item.name}`"
          @click="copy(item)"
        >
          <component :is="item.copied ? PhCheck : PhCopy" :size="18" />
        </UiButton>
      </li>
    </ul>

    <p class="sharex">
      Link style and chat previews follow your
      <NuxtLink to="/settings" class="link">uploader settings</NuxtLink>, where
      you can also download a ShareX config.
    </p>
  </div>
</template>
<style lang="stylus" scoped>
.upload
  display flex
  flex-direction column
  gap ss-lg-20
  padding ss-xl-25

  @media screen and (max-width 468px)
    padding ss-md-15

.dropzone
  display flex
  flex-direction column
  align-items center
  justify-content center
  gap ss-sm-7

  min-height 220px
  padding ss-xl-25

  border 2px dashed cs-outline
  border-radius rs-lg-10
  background none
  cursor pointer
  transition all .2s ease

  .icon
    color cs-dimmed
    margin-bottom ss-sm-7

  .title
    font-size fs-md-16
    color cs-primary

  .hint
    font-size fs-md-14
    color cs-dimmed

  &:hover, &:focus-visible, &.dragging
    border-color cs-dimmed
    background-color cs-hover-background
    outline none

.items
  display flex
  flex-direction column
  gap ss-sm-10
  margin 0
  padding 0
  list-style none

.item
  display flex
  align-items center
  gap ss-md-12
  padding ss-md-12 ss-md-15
  border 1px solid cs-outline
  border-radius rs-md-6

  .meta
    display flex
    flex-direction column
    gap ss-xs-3
    flex-grow 1
    min-width 0

  .name
    color cs-primary
    overflow hidden
    text-overflow ellipsis
    white-space nowrap

  .details
    display flex
    align-items center
    gap ss-xs-5
    font-size fs-md-14
    color cs-dimmed
    overflow hidden
    text-overflow ellipsis
    white-space nowrap

  .error-icon
    flex-shrink 0
    color cs-danger

  .bar
    height 3px
    margin-top ss-xs-3
    border-radius 2px
    background-color cs-outline
    overflow hidden

    .fill
      height 100%
      background-color cs-secondary
      transition width .2s ease

.link
  color cs-secondary
  text-decoration none
  overflow hidden
  text-overflow ellipsis

  &:hover
    text-decoration underline
    text-underline-offset 3px

.sharex
  margin 0
  font-size fs-md-14
  color cs-dimmed
  text-align center
</style>

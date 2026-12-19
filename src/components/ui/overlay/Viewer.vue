<script lang="ts" setup>
import {
  PhDownloadSimple,
  PhMagnifyingGlassMinus,
  PhMagnifyingGlassPlus,
  PhX,
} from "@phosphor-icons/vue/compact";

/** Fullscreen image viewer that zooms & pans like Telegram's. */
const { show, src, name } = defineProps<{
  show: boolean;
  src: string;
  name?: string | null;
}>();

const emit = defineEmits<(event: "close") => void>();

interface Point {
  x: number;
  y: number;
}

const STEP = Math.SQRT2;
const MAX_SCALE = 8;
const GUTTER = { x: 16, y: 64 };
const CENTER: Point = { x: 0, y: 0 };

const toast = useToast();
const stage = ref<HTMLElement | null>(null);
const image = ref<HTMLImageElement | null>(null);

const viewport = reactive({ width: 0, height: 0 });
const size = reactive({ width: 0, height: 0 });
// Zoom is relative to the fitted size
const view = reactive({ zoom: 1, x: 0, y: 0 });
const pointers = reactive(new Map<number, Point>());
let pressed = CENTER;
let returnFocus: HTMLElement | null = null;

const fit = computed(() =>
  size.width
    ? Math.min(
        1,
        (viewport.width - GUTTER.x * 2) / size.width,
        (viewport.height - GUTTER.y * 2) / size.height,
      )
    : 1,
);
const maxZoom = computed(() => MAX_SCALE / fit.value);
const percent = computed(() => Math.round(fit.value * view.zoom * 100));

const style = computed(() => ({
  width: `${size.width * fit.value}px`,
  height: `${size.height * fit.value}px`,
  transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
}));

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const point = (event: MouseEvent): Point => ({
  x: event.clientX - viewport.width / 2,
  y: event.clientY - viewport.height / 2,
});

function zoomTo(zoom: number, at = CENTER, by = CENTER) {
  const next = clamp(zoom, 1, maxZoom.value);
  const ratio = next / view.zoom;
  const bound = (offset: number, length: number, screen: number) => {
    const slack = Math.max(0, (length * fit.value * next - screen) / 2);
    return clamp(offset, -slack, slack);
  };
  view.x = bound(
    at.x - (at.x - view.x) * ratio + by.x,
    size.width,
    viewport.width,
  );
  view.y = bound(
    at.y - (at.y - view.y) * ratio + by.y,
    size.height,
    viewport.height,
  );
  view.zoom = next;
}

function toggle(at?: Point) {
  zoomTo(view.zoom > 1 ? 1 : Math.max(2, 1 / fit.value), at);
}

function measure() {
  if (!stage.value || !image.value) return;
  viewport.width = stage.value.clientWidth;
  viewport.height = stage.value.clientHeight;
  size.width = image.value.naturalWidth || viewport.width;
  size.height = image.value.naturalHeight || viewport.height;
  zoomTo(view.zoom);
}

async function copy() {
  if (!image.value) return;
  try {
    // Clipboards only take PNGs
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    canvas
      .getContext("2d")
      ?.drawImage(image.value, 0, 0, size.width, size.height);
    const png = new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => (blob ? resolve(blob) : reject())),
    );
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    toast.show("Image copied");
  } catch {
    toast.show("Couldn't copy the image", "error");
  }
}

const download = () => downloadUpload(src, name ?? "");

function onKeydown(event: KeyboardEvent) {
  if (!show || event.altKey) return;
  const command = event.ctrlKey || event.metaKey;
  if (event.key === "Escape") emit("close");
  else if (event.key === "+" || event.key === "=") zoomTo(view.zoom * STEP);
  else if (event.key === "-") zoomTo(view.zoom / STEP);
  else if (event.key === "0") toggle();
  // By key position, so any keyboard layout works
  else if (command && event.code === "KeyC") copy();
  else if (command && event.code === "KeyS") download();
  else return;
  event.preventDefault();
}

function onWheel(event: WheelEvent) {
  const notches = clamp(event.deltaY, -50, 50) / 50;
  zoomTo(view.zoom * STEP ** -notches, point(event));
}

function gesture() {
  const [a = CENTER, b = a] = pointers.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    spread: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

function onPointerDown(event: PointerEvent) {
  if (event.button) return;
  // On the pressed element, so its click lands there too
  (event.target as Element).setPointerCapture(event.pointerId);
  pressed = point(event);
  pointers.set(event.pointerId, pressed);
}

function onPointerMove(event: PointerEvent) {
  if (!pointers.has(event.pointerId)) return;
  const before = gesture();
  pointers.set(event.pointerId, point(event));
  const after = gesture();
  const pinch = before.spread ? after.spread / before.spread : 1;
  zoomTo(view.zoom * pinch, before, {
    x: after.x - before.x,
    y: after.y - before.y,
  });
}

function onPointerUp(event: PointerEvent) {
  pointers.delete(event.pointerId);
}

function onClick(event: MouseEvent) {
  const { x, y } = point(event);
  if (Math.hypot(x - pressed.x, y - pressed.y) < 5) emit("close");
}

// The page scrollbar would paint over the viewer
function lockPage(locked: boolean) {
  const { style } = document.documentElement;
  style.overflow = locked ? "hidden" : "";
  style.scrollbarGutter = locked ? "auto" : "";
}

watch(
  () => show,
  open => {
    lockPage(open);
    if (open) {
      returnFocus = document.activeElement as HTMLElement | null;
      stage.value?.focus();
    } else {
      Object.assign(view, { zoom: 1, x: 0, y: 0 });
      returnFocus?.focus();
    }
  },
  { flush: "post" },
);

onMounted(() => {
  // The image may have loaded before hydration
  if (image.value?.complete) measure();
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("resize", measure);
});
onBeforeUnmount(() => {
  lockPage(false);
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("resize", measure);
});
</script>
<template>
  <UiOverlay
    :show="show"
    :opacity="0.9"
    class="viewer"
    role="dialog"
    aria-modal="true"
    :aria-label="name || 'Image'"
  >
    <div
      ref="stage"
      class="stage"
      :class="{ zoomed: view.zoom > 1, moving: pointers.size }"
      tabindex="-1"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @click.self="onClick"
    >
      <img
        ref="image"
        :src="src"
        :alt="name ?? ''"
        :style="style"
        class="image"
        draggable="false"
        decoding="async"
        @load="measure"
        @dblclick="toggle(point($event))"
      />
    </div>
    <div class="bar">
      <span class="name">{{ name }}</span>
      <button
        type="button"
        aria-label="Zoom out"
        title="Zoom out (−)"
        :disabled="view.zoom <= 1"
        @click="zoomTo(view.zoom / STEP)"
      >
        <PhMagnifyingGlassMinus :size="22" />
      </button>
      <button
        type="button"
        class="scale"
        aria-label="Fit or actual size"
        title="Fit or actual size (0)"
        @click="toggle()"
      >
        {{ percent }}%
      </button>
      <button
        type="button"
        aria-label="Zoom in"
        title="Zoom in (+)"
        :disabled="view.zoom >= maxZoom"
        @click="zoomTo(view.zoom * STEP)"
      >
        <PhMagnifyingGlassPlus :size="22" />
      </button>
      <button
        type="button"
        aria-label="Download"
        title="Download (Ctrl+S)"
        @click="download"
      >
        <PhDownloadSimple :size="22" />
      </button>
      <button
        type="button"
        aria-label="Close"
        title="Close (Esc)"
        @click="emit('close')"
      >
        <PhX :size="22" />
      </button>
    </div>
  </UiOverlay>
</template>
<style lang="stylus" scoped>
.stage
  position absolute
  inset 0
  overflow hidden
  outline none
  touch-action none
  user-select none

  &.zoomed, &.zoomed .image
    cursor grab

  &.moving, &.moving .image
    cursor grabbing

  &.moving .image
    transition none

.image
  position absolute
  inset 0
  margin auto
  cursor zoom-in
  transition transform .2s ease, scale .3s ease

.viewer:not(.show) .image
  scale .95

.bar
  position absolute
  top 0
  left 0
  right 0

  display flex
  align-items center
  gap ss-xs-5
  padding ss-sm-10 ss-md-16

  background linear-gradient(rgba(0, 0, 0, .6), transparent)
  color rgba(255, 255, 255, .8)
  pointer-events none

  .name
    flex 1
    min-width 0
    overflow hidden
    text-overflow ellipsis
    white-space nowrap
    font-size fs-md-15

  button
    display flex
    align-items center
    justify-content center
    min-width 40px
    height 40px
    padding 0

    border none
    border-radius 999px
    background none
    color inherit
    cursor pointer
    pointer-events auto
    transition background-color .2s ease, color .2s ease

    &:hover:not(:disabled), &:focus-visible
      background-color rgba(255, 255, 255, .12)
      color white

    &:focus-visible
      outline 2px solid rgba(255, 255, 255, .5)
      outline-offset 2px

    &:disabled
      opacity .4
      cursor default

  .scale
    min-width 56px
    font-size fs-md-14
    font-variant-numeric tabular-nums
</style>

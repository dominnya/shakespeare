<script lang="ts" setup>
import type { MediaKind } from "#shared/types/api";
import type { EmbedSettings } from "#shared/utils/embed";
import type { SelectOption } from "~/composables/dropdown";
import type { LinkMode } from "~/composables/uploader";
import type { PreviewCard, PreviewPlatform } from "~/utils/previewCard";

const { embed, slug, link } = defineProps<{
  embed: EmbedSettings;
  /** Example link code, as links look with the chosen style */
  slug: string;
  link: LinkMode;
}>();

const { user } = useSession();
const origin = useRequestURL().origin;

const platform = ref<PreviewPlatform>("discord");
const kind = ref<MediaKind>("image");

const kinds: SelectOption<MediaKind>[] = [
  { label: "Image", value: "image" },
  { label: "Video", value: "video" },
  { label: "Audio", value: "audio" },
  { label: "Text", value: "text", hint: "Code, notes, logs" },
  { label: "Document", value: "other", hint: "PDFs, archives, …" },
];

/** What each platform does with these links, shown below the preview. */
const notes: Record<PreviewPlatform, string> = {
  discord:
    "Plays videos inline. Audio only plays from direct links. A custom layout replaces the card.",
  telegram: "Plays videos inline, everything else shows its preview image.",
  whatsapp:
    "Doesn't play media. Large images are swapped for a small preview, as WhatsApp drops big ones.",
  imessage: "Plays videos inline, muted. Titles fall back to the page title.",
  slack:
    "Only plays videos from a few big sites, these show their preview image.",
  x: "Shows image cards. The title sits on the image, the description only on small cards.",
  bluesky: "Shows the image cropped wide above the title.",
  mastodon: "Plays videos with the embedded player (oEmbed).",
  facebook: "Shows the image cropped wide; Messenger looks alike.",
  linkedin: "Shows the image cropped wide with the title below.",
};

/** Stand-ins until there's an upload of the kind to preview with. */
const fallbacks: Record<
  MediaKind,
  {
    mimetype: string;
    extension: string;
    size: number;
    width?: number;
    height?: number;
    duration?: number;
    placeholder: string;
  }
> = {
  image: {
    mimetype: "image/png",
    extension: "png",
    size: 248_000,
    placeholder: "Your image",
  },
  video: {
    mimetype: "video/mp4",
    extension: "mp4",
    size: 4_200_000,
    width: 1920,
    height: 1080,
    duration: 42,
    placeholder: "Your video",
  },
  audio: {
    mimetype: "audio/mpeg",
    extension: "mp3",
    size: 3_100_000,
    duration: 184,
    placeholder: "Your audio's card",
  },
  text: {
    mimetype: "text/plain",
    extension: "txt",
    size: 2_100,
    placeholder: "The text's first lines",
  },
  other: {
    mimetype: "application/pdf",
    extension: "pdf",
    size: 1_200_000,
    placeholder: "The document's card",
  },
};

// The latest upload of each kind is the sample, fetched on first use
const samples = reactive<Partial<Record<MediaKind, UploadItem | null>>>({});

async function loadSample(value: MediaKind) {
  if (value in samples) return;
  samples[value] = null;
  const [latest] = await $fetch<UploadItem[]>("/api/search", {
    query: { kind: value, quantity: 1, username: user.value?.username },
  }).catch(() => []);
  samples[value] = latest ?? null;
}

onMounted(() => loadSample(kind.value));
watch(kind, loadSample);

const card = computed<PreviewCard>(() => {
  const real = samples[kind.value] ?? null;
  const fallback = fallbacks[kind.value];
  const upload = {
    filename: slug,
    mimetype: real?.mimetype ?? fallback.mimetype,
    extension: real?.extension ?? fallback.extension,
    size: real?.size ?? fallback.size,
    width: real?.width ?? fallback.width ?? null,
    height: real?.height ?? fallback.height ?? null,
    details:
      real?.details ??
      (fallback.duration ? { duration: fallback.duration } : null),
    thumbnail: real?.thumbnail ?? null,
    createdAt: new Date().toISOString(),
    author: {
      name: user.value?.name ?? "",
      username: user.value?.username ?? null,
    },
    embed,
  };
  const preview = linkPreview(upload, origin);

  // Links use the example code, media loads from the sample upload
  const prefix = `${origin}/${encodeURIComponent(slug)}`;
  const media = (url: string) =>
    real && url.startsWith(prefix)
      ? `${origin}/${encodeURIComponent(real.filename)}${url.slice(prefix.length)}`
      : "";

  const uploadKind = getMediaKind(upload.mimetype);
  const direct =
    link === "file" || (link === "audio" && uploadKind === "audio");
  const image = preview.image;

  return {
    url:
      direct && upload.extension
        ? `${origin}/${slug}.${upload.extension}`
        : `${origin}/${slug}`,
    host: new URL(origin).host,
    embed: preview.embed,
    kind: uploadKind,
    image: image ? media(image.url) || null : null,
    aspect:
      image?.width && image.height
        ? image.width / image.height
        : uploadKind === "image" || uploadKind === "video"
          ? 16 / 9
          : 1.91,
    video: preview.video?.url ?? null,
    duration: upload.details?.duration
      ? formatDuration(upload.details.duration)
      : "",
    direct,
    fileName: publicFileName(slug, upload.extension),
    size: formatBytes(upload.size),
    discord: preview.discord,
    media,
    sender: {
      name: user.value?.name || user.value?.username || "You",
      avatar: user.value?.image ?? null,
    },
    placeholder: fallback.placeholder,
  };
});
</script>
<template>
  <div class="preview">
    <div class="toolbar">
      <span class="caption">Preview</span>
      <div class="selects">
        <UiSelect
          id="preview-platform"
          v-model="platform"
          :options="PREVIEW_PLATFORMS"
        />
        <UiSelect id="preview-sample" v-model="kind" :options="kinds" />
      </div>
    </div>

    <div class="stage" :data-platform="platform">
      <UiEmbedPlatformDiscord v-if="platform === 'discord'" :card="card" />
      <UiEmbedPlatformTelegram
        v-else-if="platform === 'telegram'"
        :card="card"
      />
      <UiEmbedPlatformWhatsapp
        v-else-if="platform === 'whatsapp'"
        :card="card"
      />
      <UiEmbedPlatformImessage
        v-else-if="platform === 'imessage'"
        :card="card"
      />
      <UiEmbedPlatformSlack v-else-if="platform === 'slack'" :card="card" />
      <UiEmbedPlatformX v-else-if="platform === 'x'" :card="card" />
      <UiEmbedPlatformBluesky v-else-if="platform === 'bluesky'" :card="card" />
      <UiEmbedPlatformMastodon
        v-else-if="platform === 'mastodon'"
        :card="card"
      />
      <UiEmbedPlatformFacebook
        v-else-if="platform === 'facebook'"
        :card="card"
      />
      <UiEmbedPlatformLinkedin v-else :card="card" />
    </div>

    <p class="note">{{ notes[platform] }}</p>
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
  flex-wrap wrap
  align-items center
  justify-content space-between
  gap ss-sm-10

  .caption
    font-size fs-md-14
    color cs-dimmed

.selects
  display flex
  flex-wrap wrap
  gap ss-sm-7

.note
  margin 0
  font-size fs-md-14
  color cs-dimmed
</style>

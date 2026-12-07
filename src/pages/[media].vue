<script lang="ts" setup>
definePageMeta({
  layout: "client",
  auth: "public",
});

const route = useRoute();
const origin = useRequestURL().origin;
const filename = String(route.params.media);

const { data: upload, error } = await useFetch<UploadItem>("/api/files", {
  query: { filename },
});

if (error.value && error.value.statusCode !== 404)
  throw createError({
    statusCode: error.value.statusCode ?? 500,
    statusMessage: error.value.statusMessage,
    fatal: true,
  });

// Link previews (Discord, Telegram, X, ...) follow the uploader's embed
// settings and need absolute URLs. Original file names are never exposed.
if (upload.value) {
  const file = upload.value;
  const embed = resolveEmbed(file);
  const kind = getMediaKind(file.mimetype);
  const raw = `${origin}/${file.filename}/raw`;
  const image = kind === "image" ? raw : undefined;
  const video = kind === "video" ? raw : undefined;
  const card = embed.enabled ? embed : null;

  useSeoMeta({
    title: embed.pageTitle,
    description: card?.description || undefined,
    themeColor: embed.color,
    ogUrl: `${origin}/${file.filename}`,
    ogType: video ? "video.other" : "website",
    ogSiteName: card?.siteName || undefined,
    ogTitle: card?.title || undefined,
    ogDescription: card?.description || undefined,
    ogImage: image,
    ogImageWidth: image ? (file.width ?? undefined) : undefined,
    ogImageHeight: image ? (file.height ?? undefined) : undefined,
    ogVideo: video,
    // The type union is narrower than what browsers play
    ogVideoType: video ? (file.mimetype as "video/mp4") : undefined,
    ogVideoWidth: video ? (file.width ?? undefined) : undefined,
    ogVideoHeight: video ? (file.height ?? undefined) : undefined,
    ogAudio: kind === "audio" ? raw : undefined,
    twitterCard: !card || card.largeImage ? "summary_large_image" : "summary",
    twitterTitle: card?.title || undefined,
    twitterDescription: card?.description || undefined,
    twitterImage: image,
  });

  // Discord takes the author & provider lines from oEmbed
  if (card && (card.author || card.siteName))
    useHead({
      link: [
        {
          rel: "alternate",
          type: "application/json+oembed",
          href: `${origin}/api/oembed?slug=${encodeURIComponent(file.filename)}`,
        },
      ],
    });
} else {
  useHead({ title: "Not found" });
}

async function onDeleted() {
  await navigateTo("/");
}
</script>
<template>
  <div v-if="upload">
    <UiPostOuter :upload="upload" @deleted="onDeleted" />
  </div>
  <div v-else id="text-center">
    <span>We could not find anything matching your search 🍃</span>
  </div>
</template>
<style lang="stylus" scoped>
#text-center
  text-align center
  padding ss-xxl-48 ss-xl-25
</style>

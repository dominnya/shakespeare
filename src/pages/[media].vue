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
  // WhatsApp only shows small images, the others get originals
  const agent = useRequestHeaders(["user-agent"])["user-agent"] ?? "";
  const preview = linkPreview(file, origin, {
    compact: /WhatsApp/i.test(agent),
  });
  const { embed, image, video, audio } = preview;
  const card = embed.enabled ? embed : null;

  useSeoMeta({
    title: embed.pageTitle,
    description: card?.description || undefined,
    themeColor: embed.color,
    ogUrl: preview.links.url,
    ogType: video ? "video.other" : "website",
    ogSiteName: card?.siteName || undefined,
    ogTitle: card?.title || undefined,
    ogDescription: card?.description || undefined,
    ogImage: image?.url,
    ogImageWidth: image?.width,
    ogImageHeight: image?.height,
    // The type unions are narrower than what platforms take
    ogImageType: image?.type as "image/png" | undefined,
    ogImageAlt: image?.alt,
    ogVideo: video?.url,
    ogVideoSecureUrl: video?.url.startsWith("https:") ? video.url : undefined,
    ogVideoType: video?.type as "video/mp4" | undefined,
    ogVideoWidth: video?.width,
    ogVideoHeight: video?.height,
    ogAudio: audio?.url,
    ogAudioType: audio?.type as "audio/mpeg" | undefined,
    twitterCard: preview.twitterCard,
    twitterTitle: card?.title || undefined,
    twitterDescription: card?.description || undefined,
    twitterImage: image?.url,
    twitterImageAlt: image?.alt,
  });

  useHead({
    link: preview.oembed
      ? [
          {
            rel: "alternate",
            type: "application/json+oembed",
            href: `${origin}/api/oembed?slug=${encodeURIComponent(file.filename)}`,
          },
        ]
      : [],
    // Discord shows the custom layout instead of the Open Graph card
    script: preview.discord
      ? [
          {
            id: "discord:component-embed",
            type: "application/json",
            innerHTML: JSON.stringify(preview.discord).replaceAll(
              "<",
              "\\u003c",
            ),
          },
        ]
      : [],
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

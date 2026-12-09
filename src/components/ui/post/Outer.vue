<script lang="ts" setup>
import {
  PhDownloadSimple,
  PhLink,
  PhLinkSimple,
  PhTrash,
} from "@phosphor-icons/vue/compact";

import type { MenuItem } from "~/composables/dropdown";

const { upload } = defineProps<{
  upload: UploadItem;
}>();

const emit = defineEmits<(event: "deleted") => void>();

const { user, isAdmin } = useSession();
const toast = useToast();

const authorName = computed(
  () => upload.author.name || upload.author.username || "Unknown",
);
const raw = computed(() => `/${upload.filename}/raw`);
// Public pages never show the name the file was uploaded with
const name = computed(() => publicFileName(upload.filename, upload.extension));
const canDelete = computed(
  () => !!user.value && (user.value.id === upload.author.id || isAdmin.value),
);

async function copy(path: string, message: string) {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    toast.show(message);
  } catch {
    toast.show("Couldn't access the clipboard", "error");
  }
}

function download() {
  const link = document.createElement("a");
  link.href = `${raw.value}?download`;
  link.download = name.value;
  link.click();
}

const menu = computed<MenuItem[]>(() => [
  {
    label: "Copy link",
    icon: PhLink,
    action: () => copy(`/${upload.filename}`, "Link copied"),
  },
  {
    label: "Copy direct link",
    icon: PhLinkSimple,
    action: () => copy(raw.value, "Direct link copied"),
  },
  { label: "Download", icon: PhDownloadSimple, action: download },
  ...(canDelete.value
    ? [
        {
          label: "Delete",
          icon: PhTrash,
          danger: true,
          action: () => (confirmDelete.value = true),
        },
      ]
    : []),
]);

const confirmDelete = ref(false);
const deleting = ref(false);
const error = reactive({ show: false, content: "" });

async function remove() {
  confirmDelete.value = false;
  if (deleting.value) return;
  deleting.value = true;
  try {
    await $fetch("/api/files", {
      method: "DELETE",
      body: { filename: upload.filename },
    });
    toast.show("Upload deleted");
    emit("deleted");
  } catch (cause) {
    error.content = errorMessage(cause);
    error.show = true;
  } finally {
    deleting.value = false;
  }
}
</script>
<template>
  <article class="post">
    <div class="header">
      <div class="author">
        <UiAvatar
          :src="upload.author.image"
          :nickname="authorName"
          :size="48"
        />
        <div class="user">
          <NuxtLink
            v-if="user && upload.author.username"
            class="nickname link"
            :to="`/@${upload.author.username}`"
          >
            {{ authorName }}
          </NuxtLink>
          <span v-else class="nickname">{{ authorName }}</span>
          <span
            v-if="
              upload.author.username &&
              upload.author.name !== upload.author.username
            "
            class="username"
          >
            @{{ upload.author.username }}
          </span>
        </div>
      </div>
      <UiMenu :items="menu" label="Upload actions" />
    </div>
    <UiPostMedia
      :src="raw"
      :mimetype="upload.mimetype"
      :extension="upload.extension"
      :name="name"
      :size="upload.size"
      :width="upload.width"
      :height="upload.height"
      :poster="posterPath(upload)"
    />
    <UiPostInfo
      :date="upload.createdAt"
      :views="upload.views"
      :size="getMediaKind(upload.mimetype) === 'other' ? null : upload.size"
    />

    <UiOverlayConfirm
      :show="confirmDelete"
      title="Delete upload"
      confirm-label="Delete"
      @close="confirmDelete = false"
      @confirm="remove"
    >
      The file and its statistics will be removed permanently. Existing links
      will stop working.
    </UiOverlayConfirm>
    <UiOverlayError
      :show="error.show"
      title="Couldn't delete the upload"
      :content="error.content"
      @close="error.show = false"
    />
  </article>
</template>
<style lang="stylus" scoped>
.post
  display flex
  flex-direction column
  gap ss-md-15

  padding-left ss-xl-25
  padding-right ss-xl-25
  padding-top ss-lg-20
  padding-bottom ss-lg-20

  @media screen and (max-width 468px)
    padding-left ss-md-15
    padding-right ss-md-15

  .header
    display flex
    align-items center
    justify-content space-between
    gap ss-md-12

  .author
    display flex
    align-items center
    gap ss-md-12
    min-width 0

    .user
      display flex
      flex-direction column
      justify-content center
      min-width 0

      .nickname,
      .username
        overflow hidden
        text-overflow ellipsis
        white-space nowrap

      .nickname
        font-size fs-md-16
        color cs-primary

        &.link
          text-decoration none

          &:hover
            text-decoration underline
            text-underline-offset 3px
            text-decoration-thickness 1px

      .username
        font-size fs-md-14
        color cs-secondary
</style>

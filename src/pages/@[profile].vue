<script lang="ts" setup>
definePageMeta({
  // A fresh instance per profile instead of reusing stale data
  key: route => route.fullPath,
});

const route = useRoute();
const { user: viewer, isAdmin } = useSession();

const username = computed(() => String(route.params.profile).toLowerCase());
const isOwnProfile = computed(() => viewer.value?.username === username.value);

const { data: profile, error } = await useFetch<PublicUser>("/api/user", {
  query: { username },
});

// Statistics & uploads are private to their owner and administrators
const canSeeUploads = computed(() => isOwnProfile.value || isAdmin.value);

/**
 * Expected height / width of a grid item before it's measured, so the
 * server-rendered layout is already balanced.
 */
function estimateHeight(post: UploadItem): number {
  const kind = getMediaKind(post.mimetype);
  if ((kind === "image" || kind === "video") && post.width && post.height)
    return 1 / previewAspect(post.width, post.height);
  if (kind === "image") return 0.75;
  if (kind === "video") return 0.5625;
  if (kind === "text") return 0.7;
  if (kind === "audio") return 0.2;
  return 0.28;
}

useHead({
  title: () =>
    profile.value?.name || profile.value?.username || "No user found",
});
</script>
<template>
  <div v-if="profile">
    <UiProfileHeader
      :avatar-url="profile.image"
      :nickname="profile.name"
      :username="profile.username"
      :with-edit-button="isOwnProfile"
      :admin="profile.role === 'admin'"
    />
    <template v-if="canSeeUploads">
      <UiProfileChart :username="profile.username" />
      <UiUploads :username="profile.username" :quantity="20">
        <template #posts="{ posts }">
          <UiMasonry
            v-if="posts.length"
            class="compact-user-posts"
            :items="posts"
            :item-key="post => post.id"
            :estimate="estimateHeight"
          >
            <template #default="{ item: post }">
              <NuxtLink
                :to="'/' + post.filename"
                class="link"
                :aria-label="post.originalName ?? post.filename"
              >
                <UiPostMedia
                  :src="'/' + post.filename + '/raw'"
                  :mimetype="post.mimetype"
                  :extension="post.extension"
                  :name="
                    post.originalName ??
                    publicFileName(post.filename, post.extension)
                  "
                  :size="post.size"
                  :width="post.width"
                  :height="post.height"
                  :poster="posterPath(post)"
                  preview
                />
              </NuxtLink>
            </template>
          </UiMasonry>
        </template>
        <template #no-posts>
          <span class="empty">No uploads yet.</span>
        </template>
        <template #no-posts-left><span /></template>
      </UiUploads>
    </template>
    <p v-else class="empty">Uploads are only visible to their owner.</p>
  </div>
  <div v-else>
    <UiProfileHeader
      :username="
        error?.statusCode === 404 ? 'No user found!' : 'Something went wrong'
      "
      :with-edit-button="false"
    />
  </div>
</template>
<style lang="stylus" scoped>
.compact-user-posts
  padding ss-sm-10

  .link
    display block
    text-decoration none
    transition opacity .3s ease

    &:hover
      transition opacity .3s ease
      opacity 0.7

    &:active
      transition opacity .3s ease
      opacity 0.5

.empty
  display block
  margin 0
  padding ss-xxl-48 ss-xl-25
  text-align center
  color cs-dimmed
</style>

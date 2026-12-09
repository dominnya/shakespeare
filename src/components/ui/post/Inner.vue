<script lang="ts" setup>
const { upload } = defineProps<{
  upload: UploadItem;
}>();

const authorName = computed(
  () => upload.author.name || upload.author.username || "Unknown",
);
const profile = computed(() =>
  upload.author.username ? `/@${upload.author.username}` : undefined,
);
</script>
<template>
  <article class="post">
    <!-- Covers the whole post; author links sit above it -->
    <NuxtLink
      :to="`/${upload.filename}`"
      class="stretched"
      :aria-label="`Open ${upload.originalName ?? upload.filename}`"
    />
    <div class="nest">
      <NuxtLink v-if="profile" :to="profile" class="above" tabindex="-1">
        <UiAvatar
          :src="upload.author.image"
          :nickname="authorName"
          :size="48"
        />
      </NuxtLink>
      <UiAvatar
        v-else
        :src="upload.author.image"
        :nickname="authorName"
        :size="48"
      />
    </div>
    <div class="content">
      <div class="author">
        <NuxtLink v-if="profile" :to="profile" class="nickname above">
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
      <UiPostMedia
        :src="`/${upload.filename}/raw`"
        :mimetype="upload.mimetype"
        :extension="upload.extension"
        :name="
          upload.originalName ??
          publicFileName(upload.filename, upload.extension)
        "
        :size="upload.size"
        :width="upload.width"
        :height="upload.height"
        :poster="posterPath(upload)"
        preview
      />
      <UiPostInfo
        :date="upload.createdAt"
        :views="upload.views"
        :size="getMediaKind(upload.mimetype) === 'other' ? null : upload.size"
      />
    </div>
  </article>
</template>
<style lang="stylus" scoped>
.post
  position relative
  transition background-color .3s ease
  display flex
  gap ss-md-12

  padding-left ss-xl-25
  padding-right ss-xl-25
  padding-top ss-lg-20
  padding-bottom ss-lg-20

  @media screen and (max-width 468px)
    padding-left ss-md-15
    padding-right ss-md-15

  &:hover
    background-color cs-hover-background
    transition background-color .3s ease

  &:active
    background-color cs-active-background
    transition background-color .3s ease

  .stretched
    position absolute
    inset 0
    z-index 1

    &:focus-visible
      outline 2px solid cs-dimmed
      outline-offset -2px

  .above
    position relative
    z-index 2

  .nest
    padding-top ss-xs-5
    padding-bottom ss-xs-5

    .above
      display flex
      text-decoration none

  .content
    display flex
    flex-direction column
    flex-grow 1
    min-width 0

    padding-top ss-sm-7
    gap ss-md-15

    .author
      display flex
      align-items center
      gap ss-xs-5
      min-width 0

      padding-left ss-xxs-2
      padding-right ss-xxs-2

      .nickname
        font-size fs-md-16
        color cs-primary
        text-decoration none
        white-space nowrap
        overflow hidden
        text-overflow ellipsis

        &:hover
          text-decoration underline
          text-underline-offset 3px
          text-decoration-thickness 1px

      .username
        font-size fs-md-14
        color cs-secondary
        user-select none
        white-space nowrap
</style>

<script lang="ts" setup>
import { PhPencilSimple } from "@phosphor-icons/vue/compact";

const { avatarUrl, username, nickname, withEditButton, admin } = defineProps<{
  avatarUrl?: string | null;
  username: string;
  nickname?: string | null;
  withEditButton?: boolean;
  admin?: boolean;
}>();
</script>
<template>
  <header id="header">
    <UiAvatar :src="avatarUrl" :nickname="nickname || username" :size="150" />
    <div id="info">
      <div id="content">
        <h1 id="nickname">
          {{ nickname || username }}
          <span v-if="admin" class="badge">Admin</span>
        </h1>
        <span v-if="nickname && nickname !== username" id="username"
          >@{{ username }}</span
        >
      </div>
      <NuxtLink
        v-if="withEditButton"
        id="edit-button"
        to="/settings"
        aria-label="Edit profile"
      >
        <PhPencilSimple :size="20" weight="fill" />
      </NuxtLink>
    </div>
  </header>
</template>
<style lang="stylus" scoped>
#header
  display flex
  flex-direction column
  align-items center
  justify-content center

  padding-top ss-xl-25
  padding-bottom ss-xl-25

  padding-left ss-xl-25
  padding-right ss-xl-25

  gap ss-lg-20
  border-bottom 1px solid cs-outline

#info
  position relative

  display flex
  align-items center
  justify-content center

  #edit-button
    position absolute
    right - ss-lg-20
    transform translateX(100%)

    transition color .3s ease
    color cs-dimmed
    cursor pointer
    height 20px

    &:hover
      transition color .3s ease
      color cs-primary

#content
  display flex
  align-items center
  justify-content center
  flex-direction column

  #nickname
    display flex
    align-items center
    gap ss-sm-7
    margin 0
    font-size fs-lg-20
    font-weight 500
    color cs-primary

    .badge
      padding ss-xxs-2 ss-sm-7
      border 1px solid cs-outline
      border-radius rs-sm-4
      font-size fs-sm-10
      font-weight 600
      letter-spacing .05em
      text-transform uppercase
      color cs-dimmed

  #username
    font-size fs-md-16
    color cs-secondary
</style>

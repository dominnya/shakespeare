<script lang="ts" setup>
import {
  PhGauge,
  PhHouse,
  PhMagnifyingGlass,
  PhNut,
  PhPaperPlaneTilt,
} from "@phosphor-icons/vue/compact";

import type { Component } from "vue";

const { user, isAdmin } = useSession();

interface Link {
  label: string;
  to: string;
  icon: Component;
}

const links = computed(() => {
  const items: Link[] = [
    { label: "Home", to: "/", icon: PhHouse },
    { label: "Upload", to: "/upload", icon: PhPaperPlaneTilt },
    { label: "Search", to: "/search", icon: PhMagnifyingGlass },
  ];
  if (isAdmin.value)
    items.push({ label: "Dashboard", to: "/dashboard", icon: PhGauge });
  items.push({ label: "Settings", to: "/settings", icon: PhNut });
  return items;
});
</script>
<template>
  <nav id="toolbar" aria-label="Main">
    <NuxtLink
      v-for="link in links"
      :key="link.label"
      :to="link.to"
      :aria-label="link.label"
      class="link"
    >
      <UiTooltip :label="link.label" position="left" class="tooltip">
        <component :is="link.icon" :size="28" class="icon" weight="fill" />
      </UiTooltip>
    </NuxtLink>
    <NuxtLink
      v-if="user"
      :to="`/@${user.username}`"
      aria-label="Profile"
      class="link profile"
    >
      <UiTooltip label="Profile" position="left" class="tooltip">
        <UiAvatar
          :src="user.image"
          :nickname="user.name || user.username"
          :size="28"
          class="icon"
        />
      </UiTooltip>
    </NuxtLink>
  </nav>
</template>
<style lang="stylus" scoped>
#toolbar
  position fixed

  display flex
  flex-direction column

  gap ss-xl-35

  padding-left ss-xl-24
  padding-right ss-xl-24

  padding-top ss-xxl-48
  padding-bottom ss-xxl-48

  @media screen and (max-width 950px)
    overflow-x auto
    overflow-y visible

    padding-top ss-md-16
    padding-bottom ss-md-16

    border-top 1px solid cs-outline
    background-color rgba(cs-background, .8)
    backdrop-filter blur(10px)
    z-index 10
    justify-content center
    flex-direction row

    width 100vw

    // Tooltips would overflow the bar on touch layouts
    .tooltip :deep(.tooltip-content)
      display none

  @media screen and (max-width 600px)
    justify-content space-around
    gap ss-md-16

.link
  color cs-dimmed
  text-decoration none
  display flex

  &.router-link-exact-active
    color cs-primary

  &.profile
    opacity .75

    &.router-link-exact-active
      opacity 1
      outline 2px solid cs-primary
      outline-offset 2px
      border-radius rs-circle

  .icon
    transition opacity 0.1s

    &:active
      transition opacity 0.1s
      opacity 0.5
</style>

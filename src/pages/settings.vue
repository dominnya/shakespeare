<script lang="ts" setup>
useHead({
  title: "Settings",
});

const { user, refresh } = useSession();
const toast = useToast();

const tabs = [
  { label: "Account", to: "/settings" },
  { label: "ShareX", to: "/settings/sharex" },
  { label: "Interface", to: "/settings/interface" },
];

const notice = reactive({ show: false, title: "", content: "" });
function notify(title: string, content: string) {
  notice.title = title;
  notice.content = content;
  notice.show = true;
}

// The avatar sits above every tab, so a picked one applies right away
// instead of waiting for a save button on one of them
const avatar = ref<File | null>(null);
const savingAvatar = ref(false);

watch(avatar, async file => {
  if (!file) return;
  savingAvatar.value = true;
  try {
    const image = await uploadAvatar(file);
    const { error } = await useAuthClient().updateUser({ image });
    if (error) throw error;
    await refresh();
    toast.show("Avatar updated");
  } catch (cause) {
    notify("Couldn't change the avatar", errorMessage(cause));
  } finally {
    savingAvatar.value = false;
    avatar.value = null;
  }
});

async function removeAvatar() {
  const { error } = await useAuthClient().updateUser({ image: null });
  if (error) return notify("Couldn't remove the avatar", errorMessage(error));
  await refresh();
}
</script>
<template>
  <div class="settings">
    <!-- Laid out like the profile page header, so the avatar stays in
         place when switching between the two pages -->
    <div class="identity">
      <UiAvatarPicker
        id="avatar"
        v-model="avatar"
        :src="user?.image"
        :nickname="user?.name || user?.username"
        :busy="savingAvatar"
      />
      <button
        v-if="user?.image && !savingAvatar"
        type="button"
        class="text-button"
        @click="removeAvatar"
      >
        Remove avatar
      </button>
    </div>

    <nav class="tabs" aria-label="Settings">
      <NuxtLink
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="tab"
        exact-active-class="current"
      >
        {{ tab.label }}
      </NuxtLink>
    </nav>

    <NuxtPage />

    <UiOverlayError
      :show="notice.show"
      :title="notice.title"
      :content="notice.content"
      @close="notice.show = false"
    />
  </div>
</template>
<style lang="stylus" scoped>
.settings
  display flex
  flex-direction column

// Same padding as the profile page header, on every screen size
.identity
  display flex
  flex-direction column
  align-items center
  gap ss-sm-10
  padding ss-xl-25

.text-button
  padding 0
  border none
  background none
  color cs-dimmed
  font-size fs-md-14
  cursor pointer

  &:hover
    color cs-secondary
    text-decoration underline

.tabs
  display flex
  border-top 1px solid cs-outline
  border-bottom 1px solid cs-outline

.tab
  flex 1 1 0
  position relative
  padding ss-md-15 ss-sm-10
  text-align center
  text-decoration none
  color cs-dimmed
  font-size fs-md-15
  transition color .2s ease, background-color .2s ease

  &:hover
    color cs-secondary
    background-color cs-hover-background

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset -2px

  // Sits on the bar's bottom border
  &::after
    content ""
    position absolute
    left ss-lg-20
    right ss-lg-20
    bottom -1px
    height 2px
    border-radius 1px
    background-color cs-primary
    opacity 0
    transition opacity .2s ease

  &.current
    color cs-primary

    &::after
      opacity 1
</style>

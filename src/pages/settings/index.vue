<script lang="ts" setup>
const { user, refresh, signOut } = useSession();

const notice = reactive({ show: false, title: "", content: "" });
function notify(title: string, content: string) {
  notice.title = title;
  notice.content = content;
  notice.show = true;
}

// Profile, the avatar is changed in the settings header
const profile = reactive({
  name: user.value?.name ?? "",
  saving: false,
});

async function saveProfile() {
  profile.saving = true;
  const { error } = await useAuthClient().updateUser({
    name: profile.name.trim() || user.value?.username,
  });
  profile.saving = false;

  if (error) return notify("Couldn't save the profile", errorMessage(error));
  await refresh();
  notify("Profile saved", "Your profile has been updated.");
}

// Password
const password = reactive({
  current: "",
  next: "",
  confirm: "",
  saving: false,
});

async function changePassword() {
  const problem =
    validatePassword(password.next) ??
    (password.next !== password.confirm ? "Passwords do not match" : undefined);
  if (problem) return notify("Couldn't change the password", problem);

  password.saving = true;
  const { error } = await useAuthClient().changePassword({
    currentPassword: password.current,
    newPassword: password.next,
    revokeOtherSessions: true,
  });
  password.saving = false;

  if (error) return notify("Couldn't change the password", errorMessage(error));

  password.current = password.next = password.confirm = "";
  notify("Password changed", "You've been signed out on your other devices.");
}
</script>
<template>
  <div>
    <UiSettingsSection title="Profile">
      <UiForm class="form" @submit.prevent="saveProfile">
        <UiField
          v-model="profile.name"
          field-name="name"
          label="Nickname"
          :placeholder="user?.username"
          autocomplete="nickname"
        />
        <div class="actions">
          <UiButton type="submit" :disabled="profile.saving"
            >Save profile</UiButton
          >
        </div>
      </UiForm>
    </UiSettingsSection>

    <UiSettingsSection title="Password">
      <UiForm class="form" @submit.prevent="changePassword">
        <input
          type="text"
          name="username"
          :value="user?.username"
          autocomplete="username"
          hidden
        />
        <UiField
          v-model="password.current"
          field-name="current-password"
          label="Current password"
          type="password"
          autocomplete="current-password"
          required
        />
        <UiField
          v-model="password.next"
          field-name="new-password"
          label="New password"
          type="password"
          autocomplete="new-password"
          required
        />
        <UiField
          v-model="password.confirm"
          field-name="confirm-password"
          label="Confirm new password"
          type="password"
          autocomplete="new-password"
          required
        />
        <div class="actions">
          <UiButton type="submit" :disabled="password.saving"
            >Change password</UiButton
          >
        </div>
      </UiForm>
    </UiSettingsSection>

    <UiSettingsSection title="Session">
      <template #description>
        Signed in as <strong>@{{ user?.username }}</strong
        >.
      </template>
      <div>
        <UiButton variant="secondary" type="button" @click="signOut"
          >Sign out</UiButton
        >
      </div>
    </UiSettingsSection>

    <UiOverlayError
      :show="notice.show"
      :title="notice.title"
      :content="notice.content"
      @close="notice.show = false"
    />
  </div>
</template>
<style lang="stylus" scoped>
// Nested selectors outrank UiForm's own rules regardless of CSS order
.section .form
  gap ss-lg-20

.actions
  display flex
  justify-content flex-end
</style>

<script lang="ts" setup>
import { PhCopy, PhDownloadSimple, PhTrash } from "@phosphor-icons/vue/compact";

import type { SelectOption } from "~/composables/dropdown";
import type { SlugType } from "~/composables/uploader";

useHead({
  title: "Settings",
});

const { user, refresh, signOut } = useSession();

const notice = reactive({ show: false, title: "", content: "" });
function notify(title: string, content: string) {
  notice.title = title;
  notice.content = content;
  notice.show = true;
}

// Profile
const profile = reactive({
  name: user.value?.name ?? "",
  avatarUrl: "",
  saving: false,
});
const avatarField = ref<{ input: HTMLInputElement | null } | null>(null);

async function saveProfile() {
  profile.saving = true;
  try {
    const image = await resolveAvatar(
      avatarField.value?.input?.files?.[0],
      profile.avatarUrl,
    );
    const { error } = await useAuthClient().updateUser({
      name: profile.name.trim() || user.value?.username,
      ...(image ? { image } : {}),
    });
    if (error) throw error;

    await refresh();
    profile.avatarUrl = "";
    if (avatarField.value?.input) avatarField.value.input.value = "";
    notify("Profile saved", "Your profile has been updated.");
  } catch (cause) {
    notify("Couldn't save the profile", errorMessage(cause));
  } finally {
    profile.saving = false;
  }
}

async function removeAvatar() {
  const { error } = await useAuthClient().updateUser({ image: null });
  if (error) return notify("Couldn't remove the avatar", errorMessage(error));
  await refresh();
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

// ShareX uploader
const { settings: uploader, params: uploadParams } = useUploaderSettings();
const toast = useToast();
const origin = useRequestURL().origin;

const slugTypes: SelectOption<SlugType>[] = [
  { label: "Letters & numbers", value: "classic", hint: "aZ3k" },
  { label: "Pronounceable", value: "pronounceable", hint: "bakuno" },
  { label: "Numbers", value: "numbers", hint: "4821" },
];
const slugLengths: SelectOption<number>[] = [
  3, 4, 5, 6, 8, 10, 12, 16, 24, 32,
].map(length => ({ label: `${length} characters`, value: length }));

/** What links will look like with the chosen style. */
const exampleSlug = computed(() => {
  const samples: Record<SlugType, string> = {
    classic: "aZ3kQ9xB2mL7pR4tW8yC1nV6hJ5sD0fG",
    numbers: "48213907561829374650192837465019",
    pronounceable: "bakunorelitavomesupiradokelunavo",
  };
  return samples[uploader.value.slugType].slice(0, uploader.value.slugLength);
});

// The preview uses the latest image upload, a placeholder otherwise
const sampleImage = ref<UploadItem | null>(null);
onMounted(async () => {
  const [latest] = await $fetch<UploadItem[]>("/api/search", {
    query: { kind: "image", quantity: 1, username: user.value?.username },
  }).catch(() => []);
  sampleImage.value = latest ?? null;
});

const sample = computed(() => ({
  image: sampleImage.value ? `/${sampleImage.value.filename}/raw` : null,
  mimetype: sampleImage.value?.mimetype ?? "image/png",
  extension: sampleImage.value?.extension ?? "png",
  size: sampleImage.value?.size ?? 248_000,
  slug: exampleSlug.value,
}));

// API keys
interface ApiKeyRow {
  id: string;
  name: string | null;
  start: string | null;
  createdAt: string | Date;
  lastRequest: string | Date | null;
}

const keys = ref<ApiKeyRow[]>([]);
const keyName = ref("ShareX");
const creating = ref(false);
/** Shown once after creation, also used to re-download the config */
const createdKey = ref("");
const keyToDelete = ref<ApiKeyRow | null>(null);

async function loadKeys() {
  const { data, error } = await useAuthClient().apiKey.list();
  if (error) return notify("Couldn't load API keys", errorMessage(error));
  keys.value = (data?.apiKeys ?? []) as ApiKeyRow[];
}

onMounted(loadKeys);

async function createAndDownload() {
  creating.value = true;
  const { data, error } = await useAuthClient().apiKey.create({
    name: keyName.value.trim() || "ShareX",
  });
  creating.value = false;

  if (error || !data)
    return notify("Couldn't create the API key", errorMessage(error));

  createdKey.value = data.key;
  downloadShareXConfig(data.key);
  await loadKeys();
}

async function deleteKey() {
  const key = keyToDelete.value;
  keyToDelete.value = null;
  if (!key) return;

  const { error } = await useAuthClient().apiKey.delete({ keyId: key.id });
  if (error) return notify("Couldn't delete the API key", errorMessage(error));
  toast.show("API key deleted");
  await loadKeys();
}

async function copyKey() {
  try {
    await navigator.clipboard.writeText(createdKey.value);
    toast.show("Key copied");
  } catch {
    toast.show("Couldn't access the clipboard", "error");
  }
}

/** Custom uploader config, see https://getsharex.com/docs/custom-uploader */
function downloadShareXConfig(key: string) {
  const { host } = window.location;
  const config = {
    Version: "17.0.0",
    Name: `Shakespeare (${host})`,
    DestinationType: "ImageUploader, TextUploader, FileUploader",
    RequestMethod: "POST",
    RequestURL: `${origin}/api/files`,
    Parameters: uploadParams.value,
    Headers: { Authorization: key },
    Body: "MultipartFormData",
    FileFormName: "file",
    URL: "{response}",
  };

  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `shakespeare-${host.replace(/[^a-z0-9.-]/gi, "_")}.sxcu`;
  link.click();
  URL.revokeObjectURL(link.href);
}
</script>
<template>
  <div class="settings">
    <section class="section">
      <h2 class="heading">Profile</h2>
      <UiForm class="form" @submit.prevent="saveProfile">
        <UiField
          v-model="profile.name"
          field-name="name"
          label="Nickname"
          :placeholder="user?.username"
          autocomplete="nickname"
        />
        <div class="field">
          <UiLabel for="avatar" label="Avatar" />
          <div class="avatar-row">
            <UiAvatar
              :src="user?.image"
              :nickname="user?.name || user?.username"
              :size="44"
            />
            <UiInput
              id="avatar"
              ref="avatarField"
              v-model="profile.avatarUrl"
              field-name="avatar"
              type="file"
              accept="image/*"
              placeholder="Link to an image..."
              class="grow"
            />
          </div>
          <button
            v-if="user?.image"
            type="button"
            class="text-button"
            @click="removeAvatar"
          >
            Remove avatar
          </button>
        </div>
        <div class="actions">
          <UiButton type="submit" :disabled="profile.saving"
            >Save profile</UiButton
          >
        </div>
      </UiForm>
    </section>

    <section class="section">
      <h2 class="heading">Password</h2>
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
    </section>

    <section class="section">
      <h2 class="heading">ShareX uploader</h2>
      <p class="description">
        Choose how links look and how they preview in chats, then create a key
        and download a ready-made ShareX config. Uploads from this browser use
        the same settings.
      </p>

      <div class="group">
        <h3 class="subheading">Links</h3>
        <div class="link-options">
          <div class="option">
            <label for="slug-type" class="option-label">Style</label>
            <UiSelect
              id="slug-type"
              v-model="uploader.slugType"
              :options="slugTypes"
            />
          </div>
          <div class="option">
            <label for="slug-length" class="option-label">Length</label>
            <UiSelect
              id="slug-length"
              v-model="uploader.slugLength"
              :options="slugLengths"
            />
          </div>
        </div>
        <p class="example">
          Links look like <code>{{ origin }}/{{ exampleSlug }}</code>
        </p>
      </div>

      <div class="group">
        <h3 class="subheading">Link preview</h3>
        <UiEmbedEditor v-model="uploader.embed" :sample="sample" />
      </div>

      <UiForm class="inline-form" @submit.prevent="createAndDownload">
        <UiInput
          v-model="keyName"
          placeholder="Key name"
          aria-label="Key name"
          maxlength="32"
          class="grow"
        />
        <UiButton type="submit" :disabled="creating">
          <PhDownloadSimple :size="18" />
          Create key &amp; download
        </UiButton>
      </UiForm>

      <div v-if="createdKey" class="new-key">
        <span class="label">
          Config downloaded — open the .sxcu file to add it to ShareX. Copy the
          key now if you need it elsewhere, it won't be shown again.
        </span>
        <div class="key-value">
          <code>{{ createdKey }}</code>
          <UiButton
            variant="secondary"
            type="button"
            aria-label="Copy key"
            @click="copyKey"
          >
            <PhCopy :size="18" />
          </UiButton>
        </div>
        <button
          type="button"
          class="text-button"
          @click="downloadShareXConfig(createdKey)"
        >
          Download the config again with the current settings
        </button>
      </div>
    </section>

    <section class="section">
      <h2 class="heading">API keys</h2>
      <p class="description">
        Keys used by ShareX and other tools. Deleting one stops uploads made
        with it.
      </p>
      <ul v-if="keys.length" class="keys">
        <li v-for="key in keys" :key="key.id" class="key">
          <div class="key-meta">
            <span class="key-name">{{ key.name || "Unnamed key" }}</span>
            <span class="key-details">
              <code>{{ key.start }}…</code> · created
              <NuxtTime :datetime="key.createdAt" date-style="medium" />
              <template v-if="key.lastRequest">
                · last used <NuxtTime :datetime="key.lastRequest" relative />
              </template>
            </span>
          </div>
          <UiButton
            variant="danger"
            type="button"
            :aria-label="`Delete ${key.name}`"
            @click="keyToDelete = key"
          >
            <PhTrash :size="18" />
          </UiButton>
        </li>
      </ul>
      <p v-else class="muted">No API keys yet.</p>
    </section>

    <section class="section">
      <h2 class="heading">Session</h2>
      <p class="description">
        Signed in as <strong>@{{ user?.username }}</strong
        >.
      </p>
      <div>
        <UiButton variant="secondary" type="button" @click="signOut"
          >Sign out</UiButton
        >
      </div>
    </section>

    <UiOverlayConfirm
      :show="!!keyToDelete"
      title="Delete API key"
      confirm-label="Delete"
      @close="keyToDelete = null"
      @confirm="deleteKey"
    >
      Uploaders using "{{ keyToDelete?.name }}" will stop working.
    </UiOverlayConfirm>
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

.section
  display flex
  flex-direction column
  gap ss-md-15
  padding ss-xl-25
  border-bottom 1px solid cs-outline

  @media screen and (max-width 468px)
    padding ss-lg-20 ss-md-15

.heading
  margin 0
  font-size fs-lg-20
  font-weight 500
  color cs-primary

.description
  margin 0
  color cs-secondary
  font-size fs-md-15

  strong
    color cs-primary
    font-weight 500

// Nested selectors outrank UiForm's own rules regardless of CSS order
.section .form
  gap ss-lg-20

.field
  display flex
  flex-direction column
  gap ss-sm-10

.avatar-row
  display flex
  align-items center
  gap ss-md-12

.grow
  flex-grow 1
  min-width 0

.text-button
  align-self flex-start
  padding 0
  border none
  background none
  color cs-dimmed
  font-size fs-md-14
  cursor pointer

  &:hover
    color cs-secondary
    text-decoration underline

.actions
  display flex
  justify-content flex-end

.keys
  display flex
  flex-direction column
  gap ss-sm-10
  margin 0
  padding 0
  list-style none

.key
  display flex
  align-items center
  gap ss-md-12
  padding ss-md-12 ss-md-15
  border 1px solid cs-outline
  border-radius rs-md-6

  .key-meta
    display flex
    flex-direction column
    gap ss-xs-3
    flex-grow 1
    min-width 0

  .key-name
    color cs-primary

  .key-details
    font-size fs-md-14
    color cs-dimmed

code
  font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
  font-size fs-md-14

.new-key
  display flex
  flex-direction column
  gap ss-md-12
  padding ss-md-15
  border 1px solid cs-dimmed
  border-radius rs-md-6

  .label
    font-size fs-md-14
    color cs-secondary

  .key-value
    display flex
    align-items center
    gap ss-sm-10

    code
      flex-grow 1
      min-width 0
      padding ss-sm-10 ss-md-12
      border-radius rs-sm-4
      background-color cs-overlay
      color cs-primary
      overflow-wrap anywhere

.group
  display flex
  flex-direction column
  gap ss-md-12

  & + .group
    margin-top ss-md-12
    padding-top ss-lg-20
    border-top 1px dashed cs-outline

.subheading
  margin 0
  font-size fs-md-16
  font-weight 500
  color cs-secondary

.link-options
  display flex
  flex-wrap wrap
  gap ss-md-15

  .option
    display flex
    flex-direction column
    gap ss-sm-7

  .option-label
    font-size fs-md-14
    color cs-dimmed

.example
  margin 0
  font-size fs-md-14
  color cs-dimmed
  overflow-wrap anywhere

  code
    color cs-secondary

.muted
  margin 0
  color cs-dimmed
  font-size fs-md-15

.section .inline-form
  flex-direction row
  align-items center
  gap ss-sm-10
</style>

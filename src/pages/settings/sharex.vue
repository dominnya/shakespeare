<script lang="ts" setup>
import { PhCopy, PhDownloadSimple, PhTrash } from "@phosphor-icons/vue/compact";

import type { SelectOption } from "~/composables/dropdown";
import type { SlugType } from "~/composables/uploader";

const { user } = useSession();

const notice = reactive({ show: false, title: "", content: "" });
function notify(title: string, content: string) {
  notice.title = title;
  notice.content = content;
  notice.show = true;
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

function downloadShareXConfig(key: string) {
  const config = shareXConfig({
    origin,
    apiKey: key,
    params: uploadParams.value,
  });
  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: "application/json",
  });
  const host = window.location.host.replace(/[^a-z0-9.-]/gi, "_");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `shakespeare-${host}.sxcu`;
  link.click();
  URL.revokeObjectURL(link.href);
}
</script>
<template>
  <div>
    <UiSettingsSection
      title="ShareX uploader"
      description="Choose how links look and how they preview in chats, then create a key and download a ready-made ShareX config. Uploads from this browser use the same settings."
    >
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
    </UiSettingsSection>

    <UiSettingsSection
      title="API keys"
      description="Keys used by ShareX and other tools. Deleting one stops uploads made with it."
    >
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
    </UiSettingsSection>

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

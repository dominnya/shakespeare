<script lang="ts" setup>
import type { EmbedSettings } from "#shared/utils/embed";

const { sample } = defineProps<{
  /** Upload the preview is rendered for */
  sample: {
    image: string | null;
    mimetype: string;
    extension: string;
    size: number;
    slug: string;
  };
}>();

const model = defineModel<EmbedSettings>({ required: true });
const { user } = useSession();

type Field = "siteName" | "author" | "title" | "description";

const fields: {
  key: Field;
  label: string;
  hint: string;
  multiline?: boolean;
}[] = [
  { key: "siteName", label: "Site name", hint: "Small line at the top" },
  { key: "author", label: "Author", hint: "Shown above the title on Discord" },
  { key: "title", label: "Title", hint: "Bold headline" },
  {
    key: "description",
    label: "Description",
    hint: "Text below the title",
    multiline: true,
  },
];

// Formatted here: `}}` inside a template interpolation would end it early
const placeholders = EMBED_PLACEHOLDERS.map(placeholder => ({
  ...placeholder,
  token: `{${placeholder.name}}`,
}));

const elements: Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement>> =
  {};
const focused = ref<Field>("title");

/** Inserts a placeholder at the cursor of the last focused field. */
async function insert(name: string) {
  const field = focused.value;
  const element = elements[field];
  const value = model.value[field];
  const token = `{${name}}`;
  const start = element?.selectionStart ?? value.length;
  const end = element?.selectionEnd ?? value.length;

  model.value[field] = (value.slice(0, start) + token + value.slice(end)).slice(
    0,
    EMBED_LIMITS[field],
  );

  await nextTick();
  element?.focus();
  element?.setSelectionRange(start + token.length, start + token.length);
}

const swatches = [
  "#C9C9C9",
  "#5865F2",
  "#3BA55C",
  "#FAA61A",
  "#ED4245",
  "#EB459E",
  "#2AABEE",
];

const hex = ref(model.value.color);
watch(
  () => model.value.color,
  color => (hex.value = color),
);
function onHexInput() {
  const value = hex.value.startsWith("#") ? hex.value : `#${hex.value}`;
  if (/^#[0-9a-f]{6}$/i.test(value)) model.value.color = value.toUpperCase();
}

const origin = useRequestURL().origin;
const resolved = computed(() =>
  resolveEmbed({
    filename: sample.slug,
    mimetype: sample.mimetype,
    extension: sample.extension,
    size: sample.size,
    createdAt: new Date().toISOString(),
    author: {
      name: user.value?.name ?? "",
      username: user.value?.username ?? null,
    },
    embed: model.value,
  }),
);

function reset() {
  model.value = { ...DEFAULT_EMBED };
}
</script>
<template>
  <div class="editor">
    <div class="row toggle">
      <div class="text">
        <span class="label">Rich preview</span>
        <span class="hint">
          {{
            model.enabled
              ? "Text card with the media"
              : "Just the media, no text"
          }}
        </span>
      </div>
      <UiSwitch v-model="model.enabled" aria-label="Rich preview" />
    </div>

    <template v-if="model.enabled">
      <div v-for="field in fields" :key="field.key" class="field">
        <label :for="`embed-${field.key}`" class="label">
          {{ field.label }} <span class="hint">· {{ field.hint }}</span>
        </label>
        <textarea
          v-if="field.multiline"
          :id="`embed-${field.key}`"
          :ref="
            element =>
              element && (elements[field.key] = element as HTMLTextAreaElement)
          "
          v-model="model[field.key]"
          class="control"
          rows="2"
          :maxlength="EMBED_LIMITS[field.key]"
          @focus="focused = field.key"
        />
        <input
          v-else
          :id="`embed-${field.key}`"
          :ref="
            element =>
              element && (elements[field.key] = element as HTMLInputElement)
          "
          v-model="model[field.key]"
          class="control"
          :maxlength="EMBED_LIMITS[field.key]"
          @focus="focused = field.key"
        />
      </div>

      <div class="field">
        <span class="label">
          Placeholders
          <span class="hint"
            >· click to insert into
            {{
              fields.find(field => field.key === focused)?.label.toLowerCase()
            }}</span
          >
        </span>
        <div class="chips">
          <UiTooltip
            v-for="placeholder in placeholders"
            :key="placeholder.name"
            :label="placeholder.description"
          >
            <button
              type="button"
              class="chip"
              @mousedown.prevent
              @click="insert(placeholder.name)"
            >
              {{ placeholder.token }}
            </button>
          </UiTooltip>
        </div>
      </div>

      <div class="row wrap">
        <div class="field">
          <span class="label">Accent colour</span>
          <div class="colors">
            <button
              v-for="swatch in swatches"
              :key="swatch"
              type="button"
              class="swatch"
              :class="{ selected: model.color === swatch }"
              :style="{ backgroundColor: swatch }"
              :aria-label="`Use ${swatch}`"
              @click="model.color = swatch"
            />
            <label
              class="swatch custom"
              :class="{ selected: !swatches.includes(model.color) }"
            >
              <input
                v-model="model.color"
                type="color"
                aria-label="Custom colour"
              />
            </label>
            <input
              v-model="hex"
              class="control hex"
              maxlength="7"
              aria-label="Colour hex code"
              @input="onHexInput"
            />
          </div>
        </div>
        <div class="field">
          <span class="label">Image</span>
          <UiSegmented
            v-model="model.largeImage"
            label="Image size"
            :options="[
              { label: 'Large', value: true },
              { label: 'Thumbnail', value: false },
            ]"
          />
        </div>
      </div>
    </template>

    <UiEmbedPreview
      :embed="resolved"
      :url="`${origin}/${sample.slug}`"
      :image="sample.image"
      :avatar="user?.image ?? null"
      :name="user?.name || user?.username || 'You'"
    />

    <button type="button" class="reset" @click="reset">
      Reset to defaults
    </button>
  </div>
</template>
<style lang="stylus" scoped>
.editor
  display flex
  flex-direction column
  gap ss-lg-18

.row
  display flex
  align-items center
  justify-content space-between
  gap ss-md-15

  &.wrap
    flex-wrap wrap
    align-items flex-start
    justify-content flex-start
    gap ss-lg-20

.text
  display flex
  flex-direction column
  gap ss-xxs-2

.field
  display flex
  flex-direction column
  gap ss-sm-7
  min-width 0

.label
  color cs-primary
  font-size fs-md-15

.hint
  color cs-dimmed
  font-size fs-md-14

.control
  padding ss-sm-10 ss-md-15
  border 1px solid cs-outline
  border-radius rs-md-6
  background-color transparent
  color cs-primary
  font-size fs-md-16
  outline none
  resize vertical
  transition border-color .2s ease

  &:focus
    border-color cs-dimmed

.chips
  display flex
  flex-wrap wrap
  gap ss-sm-7

.chip
  padding ss-xs-3 ss-sm-10
  border 1px solid cs-outline
  border-radius 999px
  background none
  color cs-secondary
  font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
  font-size fs-md-14
  cursor pointer
  transition border-color .2s ease, color .2s ease

  &:hover
    border-color cs-dimmed
    color cs-primary

.colors
  display flex
  flex-wrap wrap
  align-items center
  gap ss-sm-7

.swatch
  position relative
  width 26px
  height 26px
  padding 0
  border 2px solid transparent
  border-radius rs-circle
  box-shadow inset 0 0 0 1px rgba(0, 0, 0, .25)
  cursor pointer

  &.selected
    border-color cs-primary

  &:focus-visible
    outline 2px solid cs-dimmed
    outline-offset 2px

  &.custom
    overflow hidden
    background-image conic-gradient(#ED4245, #FAA61A, #3BA55C, #2AABEE, #5865F2, #EB459E, #ED4245)

    input
      position absolute
      inset 0
      opacity 0
      cursor pointer

.hex
  width 96px
  padding ss-xs-5 ss-sm-10
  font-family ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
  font-size fs-md-14
  text-transform uppercase

.reset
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
</style>

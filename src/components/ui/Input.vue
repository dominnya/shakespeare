<script lang="ts" setup>
defineOptions({ inheritAttrs: false });

const { type, placeholder, fieldName } = defineProps<{
  type?: string;
  placeholder?: string;
  fieldName?: string;
}>();

/** Text value; for `type="file"` it holds the alternative URL input. */
const model = defineModel<string>({ default: "" });
const fileName = ref("");
const input = ref<HTMLInputElement | null>(null);

// File inputs: layout attributes style the visible wrapper, the rest
// (accept, id, ...) configure the hidden native input
const attrs = useAttrs();
const wrapperAttrs = computed(() => ({
  class: attrs.class,
  style: attrs.style,
}));
const fileAttrs = computed(() => {
  const { class: _, style: __, ...rest } = attrs;
  return rest;
});

function onFileChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  fileName.value = file?.name ?? "";
  // A picked file replaces a typed URL
  if (file) model.value = "";
}

function onUrlInput() {
  fileName.value = "";
  if (input.value) input.value.value = "";
}

defineExpose({ input });
</script>
<template>
  <div v-if="type === 'file'" class="file-wrapper" v-bind="wrapperAttrs">
    <input
      v-model="model"
      type="text"
      class="text input splice"
      :name="fieldName + 'Url'"
      :placeholder="fileName || placeholder"
      :aria-label="placeholder"
      @input="onUrlInput"
    />
    <label class="file input">
      <input
        ref="input"
        type="file"
        :name="fieldName"
        v-bind="fileAttrs"
        @change="onFileChange"
      />
      {{ fileName ? "Change" : "Select File" }}
    </label>
  </div>
  <input
    v-else
    ref="input"
    v-model="model"
    :type="type"
    :placeholder="placeholder"
    :name="fieldName"
    class="text input"
    v-bind="$attrs"
  />
</template>
<style lang="stylus" scoped>
.file-wrapper
  display flex

  .file
    border 1px solid cs-outline
    border-radius 0 rs-md-6 rs-md-6 0

    background-color cs-outline
    color cs-secondary
    cursor pointer
    white-space nowrap

    transition border .2s ease

    input[type="file"]
      display none

    &:hover
      border 1px solid cs-dimmed

      transition border .2s ease

  .text
    min-width 0
    flex-grow 1
    border-top-right-radius 0
    border-bottom-right-radius 0

.text
  background-color transparent
  border 1px solid cs-outline
  border-radius rs-md-6

  font-size fs-md-16
  color cs-primary
  outline none

  transition border .2s ease

  &::placeholder
    color cs-dimmed

  &:focus
    border 1px solid cs-dimmed

    transition border .2s ease

  &:disabled
    background-color cs-disabled-input
    color cs-dimmed

.input
  appearance none

  padding-top ss-sm-10
  padding-bottom ss-sm-10

  padding-left ss-md-15
  padding-right ss-md-15
</style>

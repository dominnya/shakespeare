<script lang="ts" setup>
const {
  show,
  title,
  confirmLabel = "Confirm",
} = defineProps<{
  show: boolean;
  title: string;
  confirmLabel?: string;
}>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "confirm"): void;
}>();

useEscapeKey(
  () => show,
  () => emit("close"),
);
</script>
<template>
  <UiOverlay :show="show" :opacity="0.5" @click.self="emit('close')">
    <UiModal :title="title" role="alertdialog" @close="emit('close')">
      <slot />
      <div class="actions">
        <UiButton variant="secondary" type="button" @click="emit('close')">
          Cancel
        </UiButton>
        <UiButton variant="danger" type="button" @click="emit('confirm')">
          {{ confirmLabel }}
        </UiButton>
      </div>
    </UiModal>
  </UiOverlay>
</template>
<style lang="stylus" scoped>
.actions
  display flex
  justify-content flex-end
  gap ss-sm-10
  margin-top ss-lg-20
</style>

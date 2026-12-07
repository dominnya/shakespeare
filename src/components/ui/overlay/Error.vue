<script lang="ts" setup>
const { show, title, content } = defineProps<{
  show: boolean;
  title: string;
  content: string;
}>();

const emit = defineEmits<(event: "close") => void>();

useEscapeKey(
  () => show,
  () => emit("close"),
);
</script>
<template>
  <UiOverlay :show="show" :opacity="0.5" @click.self="emit('close')">
    <UiModal :title="title" role="alertdialog" @close="emit('close')">
      {{ content }}
    </UiModal>
  </UiOverlay>
</template>

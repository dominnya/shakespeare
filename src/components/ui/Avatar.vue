<script lang="ts" setup>
const { src, nickname, size } = defineProps<{
  src?: string | null;
  nickname?: string | null;
  size: number;
}>();

const failed = ref(false);
watch(
  () => src,
  () => (failed.value = false),
);

const avatarSize = computed(() => `${size}px`);
const presetLetterSize = computed(() => `${size * 0.5}px`);
const letter = computed(() => (nickname ?? "").trim().charAt(0).toUpperCase());
</script>
<template>
  <img
    v-if="src && !failed"
    :src="src"
    :alt="nickname ?? ''"
    loading="lazy"
    class="avatar"
    v-bind="$attrs"
    @error="failed = true"
  />
  <div v-else class="avatar preset" aria-hidden="true" v-bind="$attrs">
    {{ letter }}
  </div>
</template>
<style lang="stylus" scoped>
.avatar
  flex-shrink 0
  border-radius rs-circle
  object-fit cover
  width v-bind(avatarSize)
  height v-bind(avatarSize)
  background-color cs-outline
  color transparent

  &.preset
    display flex
    align-items center
    justify-content center

    color cs-dimmed
    aspect-ratio 1

    font-size v-bind(presetLetterSize)
    font-weight bold
    text-align center
    user-select none
</style>

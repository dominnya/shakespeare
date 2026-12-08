<script lang="ts" setup>
const { title, description } = defineProps<{
  title?: string;
  description?: string;
}>();
</script>
<template>
  <section class="section">
    <h2 v-if="title" class="heading">{{ title }}</h2>
    <p v-if="description || $slots.description" class="description">
      <slot name="description">{{ description }}</slot>
    </p>
    <slot />
  </section>
</template>
<style lang="stylus" scoped>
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

  :deep(strong)
    color cs-primary
    font-weight 500
</style>

<script lang="ts" setup>
import type { NuxtError } from "#app";

const { error } = defineProps<{
  error: NuxtError;
}>();

const notFound = computed(() => error.statusCode === 404);

useHead({
  title: notFound.value ? "Not found" : "Error",
});
</script>
<template>
  <LayoutWrapper class="direction">
    <LayoutMain class="center">
      <div class="error">
        <span class="code">{{ error.statusCode }}</span>
        <h1 class="title">
          {{ notFound ? "There's nothing here 🍃" : "Something went wrong" }}
        </h1>
        <p v-if="!notFound && error.message" class="message">
          {{ error.message }}
        </p>
        <UiButton type="button" @click="clearError({ redirect: '/' })"
          >Go home</UiButton
        >
      </div>
    </LayoutMain>
  </LayoutWrapper>
</template>
<style lang="stylus" scoped>
.direction
  flex-direction column

.center
  display flex
  margin auto
  justify-content center
  flex-direction column

.error
  display flex
  flex-direction column
  align-items center
  gap ss-md-15
  padding ss-xxl-48 ss-xl-25
  text-align center

  .code
    font-size 64px
    font-weight 200
    color cs-dimmed

  .title
    margin 0
    font-size fs-lg-20
    font-weight 500
    color cs-primary

  .message
    margin 0
    color cs-secondary
</style>

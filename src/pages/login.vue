<script lang="ts" setup>
definePageMeta({
  layout: "client",
  auth: "guest",
});

useHead({
  title: "Login",
});

const { data: setup } = await useFetch<SetupStatus>("/api/setup");
if (setup.value?.needsSetup) await navigateTo("/register");

const { refresh } = useSession();

// Submitting before hydration would bypass the handler
const hydrated = ref(false);
onMounted(() => (hydrated.value = true));

const username = ref("");
const password = ref("");

const loading = reactive({
  state: "Logging into an account...",
  show: false,
});
const error = reactive({
  title: "Couldn't log in",
  content: "",
  show: false,
});

async function login() {
  loading.show = true;

  const { error: failure } = await useAuthClient().signIn.username({
    username: username.value.trim(),
    password: password.value,
  });

  if (failure) {
    loading.show = false;
    error.content =
      failure.status === 429
        ? "Too many attempts, wait a minute and try again."
        : errorMessage(failure);
    error.show = true;
    return;
  }

  await refresh();
  await navigateTo("/");
  loading.show = false;
}
</script>
<template>
  <div id="padding">
    <img
      src="/logo/shakespeare-transparent.svg"
      alt="Shakespeare"
      class="logo"
    />
    <UiForm @submit.prevent="login">
      <UiGroup>
        <UiField
          v-model="username"
          field-name="username"
          placeholder="crazyjoe168"
          label="Username"
          autocomplete="username"
          autocapitalize="none"
          required
        />
        <UiField
          v-model="password"
          field-name="password"
          label="Password"
          type="password"
          autocomplete="current-password"
          required
        />
      </UiGroup>
      <div id="submit-footer">
        <span class="note">Accounts are created by an administrator</span>
        <UiButton id="button" type="submit" :disabled="!hydrated"
          >Login</UiButton
        >
      </div>
    </UiForm>

    <UiOverlayLoading :show="loading.show" :state="loading.state" />
    <UiOverlayError
      :show="error.show"
      :title="error.title"
      :content="error.content"
      @close="error.show = false"
    />
  </div>
</template>
<style lang="stylus" scoped>
#padding
  padding-left ss-xl-25
  padding-right ss-xl-25

.logo
  display block
  width 320px
  max-width 70%
  margin 0 auto ss-xl-35

#submit-footer
  display flex
  justify-content space-between
  align-items center
  gap ss-sm-10

  .note
    color cs-dimmed
    font-size fs-md-15

  @media screen and (max-width 468px)
    flex-direction column-reverse

    #button
      width 100%

    .note
      text-align center
</style>

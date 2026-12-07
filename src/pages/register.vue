<script lang="ts" setup>
definePageMeta({
  layout: "client",
  auth: "guest",
});

useHead({
  title: "Register",
});

// Registration only bootstraps the first (administrator) account
const { data: setup } = await useFetch<SetupStatus>("/api/setup");
if (!setup.value?.needsSetup) await navigateTo("/login");

const { refresh } = useSession();

// Submitting before hydration would bypass the handler
const hydrated = ref(false);
onMounted(() => (hydrated.value = true));

const form = reactive({
  username: "",
  nickname: "",
  avatarUrl: "",
  password: "",
  passwordConfirm: "",
});
const avatarField = ref<{ input: HTMLInputElement | null } | null>(null);

const usernameTooltip = reactive({ label: "", show: false });
const passwordTooltip = reactive({ label: "", show: false });
const passwordConfirmTooltip = reactive({ label: "", show: false });

const loading = reactive({
  state: "Creating an account...",
  show: false,
});
const error = reactive({
  title: "An error occured",
  content: "",
  show: false,
});

function showError(title: string, cause: unknown) {
  loading.show = false;
  error.title = title;
  error.content = errorMessage(cause);
  error.show = true;
}

function validate(): boolean {
  const usernameProblem = validateUsername(form.username);
  if (usernameProblem) {
    usernameTooltip.label = usernameProblem;
    usernameTooltip.show = true;
    return false;
  }

  const passwordProblem = validatePassword(form.password);
  if (passwordProblem) {
    passwordTooltip.label = passwordProblem;
    passwordTooltip.show = true;
    return false;
  }

  if (form.password !== form.passwordConfirm) {
    passwordConfirmTooltip.label = "Passwords do not match";
    passwordConfirmTooltip.show = true;
    return false;
  }

  return true;
}

async function register() {
  if (!validate()) return;

  loading.state = "Creating an account...";
  loading.show = true;

  const client = useAuthClient();
  const username = form.username.trim();

  const { error: failure } = await client.signUp.email({
    email: placeholderEmail(username),
    password: form.password,
    name: form.nickname.trim() || username,
    username,
  });

  if (failure) {
    if (failure.code === "USERNAME_IS_ALREADY_TAKEN") {
      loading.show = false;
      usernameTooltip.label = "Username is already taken";
      usernameTooltip.show = true;
      return;
    }
    return showError("Couldn't create the account", failure);
  }

  // The account exists from here on, avatar problems don't undo it
  try {
    loading.state = "Uploading avatar...";
    const image = await resolveAvatar(
      avatarField.value?.input?.files?.[0],
      form.avatarUrl,
    );
    if (image) {
      loading.state = "Assigning avatar...";
      const { error: updateFailure } = await client.updateUser({ image });
      if (updateFailure) throw updateFailure;
    }
  } catch (cause) {
    await refresh();
    showError("Couldn't set the avatar", cause);
    return;
  }

  await refresh();
  await navigateTo("/");
  loading.show = false;
}

async function closeError() {
  error.show = false;
  // Account was created even though the avatar failed
  if (useSession().user.value) await navigateTo("/");
}
</script>
<template>
  <div id="padding">
    <img src="/logo/shakespeare.svg" alt="Shakespeare" class="logo" />
    <p class="intro">
      Welcome! Create the first account to set up this instance.
    </p>
    <UiForm @submit.prevent="register">
      <UiGroup>
        <UiTooltip
          :label="usernameTooltip.label"
          :show="usernameTooltip.show"
          position="bottom"
          with-arrow
          dont-show-on-hover
          @input="usernameTooltip.show = false"
        >
          <UiField
            v-model="form.username"
            field-name="username"
            placeholder="crazyjoe168"
            label="Username"
            note="Permanent identifier"
            autocomplete="username"
            autocapitalize="none"
            required
          />
        </UiTooltip>
        <UiField
          v-model="form.nickname"
          field-name="nickname"
          placeholder="Crazy Joe"
          label="Nickname"
          autocomplete="nickname"
        />
        <div class="avatar-field">
          <UiLabel for="avatar" label="Avatar" />
          <UiInput
            id="avatar"
            ref="avatarField"
            v-model="form.avatarUrl"
            field-name="avatar"
            placeholder="Link to an image..."
            type="file"
            accept="image/*"
          />
        </div>
      </UiGroup>
      <UiGroup>
        <UiTooltip
          :label="passwordTooltip.label"
          :show="passwordTooltip.show"
          position="bottom"
          with-arrow
          dont-show-on-hover
          @input="passwordTooltip.show = false"
        >
          <UiField
            v-model="form.password"
            field-name="password"
            label="Password"
            type="password"
            autocomplete="new-password"
            required
          />
        </UiTooltip>
        <UiTooltip
          :label="passwordConfirmTooltip.label"
          :show="passwordConfirmTooltip.show"
          position="bottom"
          with-arrow
          dont-show-on-hover
          @input="passwordConfirmTooltip.show = false"
        >
          <UiField
            v-model="form.passwordConfirm"
            field-name="password-confirm"
            label="Confirm password"
            type="password"
            autocomplete="new-password"
            required
          />
        </UiTooltip>
      </UiGroup>
      <div id="submit-footer">
        <span id="note">
          Your account will be assigned as an Administrator
        </span>
        <UiButton id="button" type="submit" :disabled="!hydrated"
          >Register</UiButton
        >
      </div>
    </UiForm>

    <UiOverlayLoading :show="loading.show" :state="loading.state" />
    <UiOverlayError
      :show="error.show"
      :title="error.title"
      :content="error.content"
      @close="closeError"
    />
  </div>
</template>
<style lang="stylus" scoped>
#padding
  padding-left ss-xl-25
  padding-right ss-xl-25

.logo
  display block
  width 220px
  max-width 70%
  margin 0 auto ss-lg-20

.intro
  margin 0 0 ss-xl-35
  text-align center
  color cs-secondary

.avatar-field
  display flex
  flex-direction column
  gap ss-sm-10

#submit-footer
  display flex
  justify-content space-between
  align-items center

  #note
    color cs-dimmed
    font-size fs-md-16

  @media screen and (max-width 468px)
    flex-direction column-reverse
    gap ss-sm-10

    #button
      width 100%

    #note
      text-align center
</style>

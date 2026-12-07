<script lang="ts" setup>
import {
  PhKey,
  PhProhibit,
  PhShieldCheck,
  PhTrash,
} from "@phosphor-icons/vue/compact";

definePageMeta({
  auth: "admin",
});

useHead({
  title: "Dashboard",
});

const { user: viewer } = useSession();

const { data: stats, refresh: refreshStats } =
  await useFetch<InstanceStats>("/api/stats");

interface ManagedUser {
  id: string;
  name: string;
  username?: string | null;
  image?: string | null;
  role?: string | null;
  banned?: boolean | null;
  createdAt: string | Date;
}

const users = ref<ManagedUser[]>([]);
const loadingUsers = ref(true);

const notice = reactive({ show: false, title: "", content: "" });
function notify(title: string, content: string) {
  notice.title = title;
  notice.content = content;
  notice.show = true;
}

async function loadUsers() {
  const { data, error } = await useAuthClient().admin.listUsers({
    query: { limit: 200, sortBy: "createdAt", sortDirection: "asc" },
  });
  loadingUsers.value = false;
  if (error) return notify("Couldn't load users", errorMessage(error));
  users.value = (data?.users ?? []) as ManagedUser[];
}

onMounted(loadUsers);

async function reload() {
  await Promise.all([loadUsers(), refreshStats()]);
}

// Create user
const form = reactive({
  username: "",
  name: "",
  password: "",
  role: "user" as "user" | "admin",
  creating: false,
});

async function createUser() {
  const problem =
    validateUsername(form.username.trim()) ?? validatePassword(form.password);
  if (problem) return notify("Couldn't create the user", problem);

  form.creating = true;
  const username = form.username.trim().toLowerCase();
  const { error } = await useAuthClient().admin.createUser({
    email: placeholderEmail(username),
    password: form.password,
    name: form.name.trim() || username,
    role: form.role,
    data: { username },
  });
  form.creating = false;

  if (error) return notify("Couldn't create the user", errorMessage(error));

  notify(
    "User created",
    `@${username} can now sign in with the password you set.`,
  );
  form.username = form.name = form.password = "";
  form.role = "user";
  await reload();
}

// Actions
async function toggleRole(target: ManagedUser) {
  const role = target.role === "admin" ? "user" : "admin";
  const { error } = await useAuthClient().admin.setRole({
    userId: target.id,
    role,
  });
  if (error) return notify("Couldn't change the role", errorMessage(error));
  await loadUsers();
}

async function toggleBan(target: ManagedUser) {
  const client = useAuthClient().admin;
  const { error } = target.banned
    ? await client.unbanUser({ userId: target.id })
    : await client.banUser({ userId: target.id });
  if (error) return notify("Couldn't update the user", errorMessage(error));
  await loadUsers();
}

const passwordTarget = ref<ManagedUser | null>(null);
const newPassword = ref("");

async function setPassword() {
  const target = passwordTarget.value;
  if (!target) return;

  const problem = validatePassword(newPassword.value);
  if (problem) return notify("Couldn't set the password", problem);

  const { error } = await useAuthClient().admin.setUserPassword({
    userId: target.id,
    newPassword: newPassword.value,
  });
  passwordTarget.value = null;
  newPassword.value = "";
  if (error) return notify("Couldn't set the password", errorMessage(error));
  notify(
    "Password updated",
    `@${target.username} can sign in with the new password.`,
  );
}

const deleteTarget = ref<ManagedUser | null>(null);

async function deleteUser() {
  const target = deleteTarget.value;
  deleteTarget.value = null;
  if (!target) return;

  const { error } = await useAuthClient().admin.removeUser({
    userId: target.id,
  });
  if (error) return notify("Couldn't delete the user", errorMessage(error));
  await reload();
}

const cards = computed(() => [
  { label: "Users", value: stats.value?.users ?? 0 },
  { label: "Uploads", value: stats.value?.uploads ?? 0 },
  { label: "Storage", value: formatBytes(stats.value?.storage ?? 0) },
  { label: "Views", value: stats.value?.views ?? 0 },
  { label: "Views · 7 days", value: stats.value?.viewsThisWeek ?? 0 },
]);
</script>
<template>
  <div class="dashboard">
    <section class="section">
      <h1 class="heading">Dashboard</h1>
      <div class="cards">
        <div v-for="card in cards" :key="card.label" class="card">
          <span class="value">{{ card.value }}</span>
          <span class="label">{{ card.label }}</span>
        </div>
      </div>
    </section>

    <section class="section">
      <h2 class="heading">Users</h2>
      <p v-if="loadingUsers" class="muted">Loading…</p>
      <ul v-else class="users">
        <li
          v-for="member in users"
          :key="member.id"
          class="user"
          :class="{ banned: member.banned }"
        >
          <NuxtLink :to="`/@${member.username}`" class="identity">
            <UiAvatar
              :src="member.image"
              :nickname="member.name || member.username"
              :size="40"
            />
            <div class="names">
              <span class="name">
                {{ member.name || member.username }}
                <span v-if="member.role === 'admin'" class="badge">Admin</span>
                <span v-if="member.banned" class="badge danger">Banned</span>
              </span>
              <span class="details">
                @{{ member.username }} ·
                {{ stats?.perUser[member.id]?.uploads ?? 0 }} uploads ·
                {{ formatBytes(stats?.perUser[member.id]?.storage ?? 0) }}
              </span>
            </div>
          </NuxtLink>
          <div v-if="member.id !== viewer?.id" class="actions">
            <UiTooltip
              :label="member.role === 'admin' ? 'Make user' : 'Make admin'"
            >
              <UiButton
                variant="secondary"
                type="button"
                :aria-label="
                  member.role === 'admin' ? 'Make user' : 'Make admin'
                "
                @click="toggleRole(member)"
              >
                <PhShieldCheck
                  :size="18"
                  :weight="member.role === 'admin' ? 'fill' : 'regular'"
                />
              </UiButton>
            </UiTooltip>
            <UiTooltip label="Set password">
              <UiButton
                variant="secondary"
                type="button"
                aria-label="Set password"
                @click="passwordTarget = member"
              >
                <PhKey :size="18" />
              </UiButton>
            </UiTooltip>
            <UiTooltip :label="member.banned ? 'Unban' : 'Ban'">
              <UiButton
                variant="secondary"
                type="button"
                :aria-label="member.banned ? 'Unban' : 'Ban'"
                @click="toggleBan(member)"
              >
                <PhProhibit
                  :size="18"
                  :weight="member.banned ? 'fill' : 'regular'"
                />
              </UiButton>
            </UiTooltip>
            <UiTooltip label="Delete">
              <UiButton
                variant="danger"
                type="button"
                aria-label="Delete"
                @click="deleteTarget = member"
              >
                <PhTrash :size="18" />
              </UiButton>
            </UiTooltip>
          </div>
          <span v-else class="muted you">You</span>
        </li>
      </ul>
    </section>

    <section class="section">
      <h2 class="heading">Create user</h2>
      <UiForm class="form" @submit.prevent="createUser">
        <div class="row">
          <UiField
            v-model="form.username"
            field-name="new-username"
            label="Username"
            placeholder="crazyjoe168"
            autocomplete="off"
            autocapitalize="none"
            required
          />
          <UiField
            v-model="form.name"
            field-name="new-name"
            label="Nickname"
            placeholder="Crazy Joe"
            autocomplete="off"
          />
        </div>
        <div class="row">
          <UiField
            v-model="form.password"
            field-name="new-password"
            label="Password"
            type="password"
            autocomplete="new-password"
            required
          />
          <div class="role">
            <UiLabel for="new-role" label="Role" />
            <UiSelect
              id="new-role"
              v-model="form.role"
              :options="[
                {
                  label: 'User',
                  value: 'user',
                  hint: 'Sees only their own uploads',
                },
                {
                  label: 'Administrator',
                  value: 'admin',
                  hint: 'Manages users & all uploads',
                },
              ]"
            />
          </div>
        </div>
        <div class="submit">
          <UiButton type="submit" :disabled="form.creating"
            >Create user</UiButton
          >
        </div>
      </UiForm>
    </section>

    <UiOverlay
      :show="!!passwordTarget"
      :opacity="0.5"
      @click.self="passwordTarget = null"
    >
      <UiModal
        :title="`Set password for @${passwordTarget?.username}`"
        @close="passwordTarget = null"
      >
        <UiForm @submit.prevent="setPassword">
          <UiField
            v-model="newPassword"
            field-name="reset-password"
            label="New password"
            type="password"
            autocomplete="new-password"
            required
          />
          <div class="submit">
            <UiButton type="submit">Set password</UiButton>
          </div>
        </UiForm>
      </UiModal>
    </UiOverlay>
    <UiOverlayConfirm
      :show="!!deleteTarget"
      title="Delete user"
      confirm-label="Delete"
      @close="deleteTarget = null"
      @confirm="deleteUser"
    >
      @{{ deleteTarget?.username }} and all of their uploads will be removed
      permanently.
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

.muted
  margin 0
  color cs-dimmed
  font-size fs-md-15

.cards
  display grid
  grid-template-columns repeat(auto-fill, minmax(150px, 1fr))
  gap ss-sm-10

.card
  display flex
  flex-direction column
  gap ss-xs-3
  padding ss-md-15
  border 1px solid cs-outline
  border-radius rs-md-6

  .value
    font-size fs-lg-20
    color cs-primary

  .label
    font-size fs-md-14
    color cs-dimmed

.users
  display flex
  flex-direction column
  margin 0
  padding 0
  list-style none

.user
  display flex
  align-items center
  justify-content space-between
  gap ss-md-12
  padding ss-md-12 0
  border-bottom 1px solid cs-outline

  &:last-child
    border-bottom none

  &.banned .identity
    opacity .6

  .identity
    display flex
    align-items center
    gap ss-md-12
    min-width 0
    text-decoration none

  .names
    display flex
    flex-direction column
    min-width 0

  .name
    display flex
    align-items center
    flex-wrap wrap
    gap ss-sm-7
    color cs-primary

  .details
    font-size fs-md-14
    color cs-dimmed
    white-space nowrap
    overflow hidden
    text-overflow ellipsis

  .actions
    display flex
    flex-shrink 0
    gap ss-xs-5

    .button
      padding ss-sm-7

  .you
    flex-shrink 0
    font-size fs-md-14

.badge
  padding 1px ss-sm-7
  border 1px solid cs-outline
  border-radius rs-sm-4
  font-size fs-sm-10
  font-weight 600
  letter-spacing .05em
  text-transform uppercase
  color cs-dimmed

  &.danger
    border-color cs-danger
    color cs-danger

// Nested selector outranks UiForm's own rules regardless of CSS order
.section .form
  gap ss-lg-20

.row
  display grid
  grid-template-columns 1fr 1fr
  gap ss-md-15

  @media screen and (max-width 468px)
    grid-template-columns 1fr

.role
  display flex
  flex-direction column
  gap ss-sm-10

.submit
  display flex
  justify-content flex-end
</style>

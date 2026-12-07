/**
 * Route access, declared per page with `definePageMeta({ auth })`:
 *
 * - `"user"` (default) — signed-in users
 * - `"admin"` — administrators
 * - `"guest"` — signed-out visitors (sign in & setup pages)
 * - `"public"` — everyone (shared media)
 */
export default defineNuxtRouteMiddleware(async to => {
  const { user, isAdmin, loaded, refresh } = useSession();
  if (!loaded.value) await refresh();

  // Unknown routes render the 404 page instead of redirecting
  if (to.matched.length === 0) return;

  const access = to.meta.auth ?? "user";

  if (access === "public") return;

  if (access === "guest") {
    if (user.value) return navigateTo("/");
    return;
  }

  if (!user.value) {
    const setup = await useRequestFetch()<SetupStatus>("/api/setup").catch(
      () => null,
    );
    return navigateTo(setup?.needsSetup ? "/register" : "/login");
  }

  if (access === "admin" && !isAdmin.value) return navigateTo("/");
});

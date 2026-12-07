export interface SessionUser {
  id: string;
  name: string;
  username: string;
  image: string | null;
  role: string | null;
  createdAt: string;
}

interface SessionResponse {
  user: SessionUser;
  session: { id: string; expiresAt: string };
}

/**
 * The signed-in user, shared between server render and client.
 * `refresh()` re-reads the session cookie through the API.
 */
export function useSession() {
  const data = useState<SessionResponse | null>("auth:session", () => null);
  const loaded = useState("auth:loaded", () => false);
  const request = useRequestFetch();

  const user = computed(() => data.value?.user ?? null);
  const isAdmin = computed(() => user.value?.role === "admin");

  async function refresh() {
    data.value = await request<SessionResponse | null>(
      "/api/auth/get-session",
    ).catch(() => null);
    loaded.value = true;
  }

  async function signOut() {
    await useAuthClient().signOut();
    data.value = null;
    await navigateTo("/login");
  }

  return { data, user, isAdmin, loaded, refresh, signOut };
}

import { apiKeyClient } from "@better-auth/api-key/client";
import { adminClient, usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/vue";

function createClient() {
  return createAuthClient({
    baseURL: window.location.origin,
    plugins: [usernameClient(), adminClient(), apiKeyClient()],
  });
}

let client: ReturnType<typeof createClient> | undefined;

/**
 * Better Auth client for interactive actions (sign in, API keys, user
 * management). Browser only: server rendering reads the session through
 * {@link useSession} instead.
 */
export function useAuthClient() {
  if (import.meta.server)
    throw new Error("The auth client is only available in the browser");

  client ??= createClient();
  return client;
}

/** Turns a Better Auth or `$fetch` error into a readable message. */
export function errorMessage(
  error: unknown,
  fallback = "Something went wrong, please try again.",
): string {
  if (!error || typeof error !== "object") return fallback;

  const value = error as {
    message?: string;
    statusText?: string;
    data?: { message?: string };
  };

  return value.data?.message || value.message || value.statusText || fallback;
}

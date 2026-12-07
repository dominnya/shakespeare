/**
 * ## Better Auth handler
 *
 * Serves every `/api/auth/*` endpoint (sign in/up/out, sessions, API keys,
 * admin user management).
 *
 * @see {@link https://www.better-auth.com/docs/integrations/nuxt Better Auth with Nuxt}
 */
export default defineEventHandler(event => auth.handler(toWebRequest(event)));

/**
 * ## Setup status
 *
 * Tells the client whether the instance still needs its first
 * (administrator) account, which decides where sign-in redirects to.
 */
export default defineEventHandler(
  async (): Promise<SetupStatus> => ({ needsSetup: !(await usersExist()) }),
);

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 8;

/**
 * Better Auth requires an email address, Shakespeare signs in with usernames.
 * Accounts get a placeholder on the reserved `.invalid` TLD (RFC 2606).
 */
export function placeholderEmail(username: string): string {
  return `${username.toLowerCase()}@users.shakespeare.invalid`;
}

/** Returns a problem description, or `undefined` when the username is valid. */
export function validateUsername(username: string): string | undefined {
  if (username.length < USERNAME_MIN_LENGTH)
    return `Username should be at least ${USERNAME_MIN_LENGTH} characters long`;
  if (username.length > USERNAME_MAX_LENGTH)
    return `Username should be at most ${USERNAME_MAX_LENGTH} characters long`;
  if (!USERNAME_PATTERN.test(username))
    return "Username can only include latin characters, numbers & underscores";
}

/** Returns a problem description, or `undefined` when the password is valid. */
export function validatePassword(password: string): string | undefined {
  if (password.length < PASSWORD_MIN_LENGTH)
    return `Password should be at least ${PASSWORD_MIN_LENGTH} characters long`;
}

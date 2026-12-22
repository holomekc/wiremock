import { PASSWORD_MIN_LENGTH, USERNAME_PATTERN } from "./login.service";

/** @return why the new password is not acceptable or null if it is fine */
export const passwordProblem = (password: string, repeat: string): string | null => {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `The password needs at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password !== repeat) {
    return "The passwords do not match.";
  }
  return null;
};

/** @return why the user name is not acceptable or null if it is fine */
export const usernameProblem = (username: string): string | null =>
  new RegExp(USERNAME_PATTERN).test(username) ? null : "Only letters, digits and . _ @ - (max. 64).";

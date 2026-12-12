/** An error whose message is safe to show to the user. */
export class UserError extends Error {
  constructor(message: string, public code = "bad_request", public status = 400) {
    super(message);
  }
}
export function userMessage(e: unknown, fallback = "Something went wrong. Please try again.") {
  return e instanceof UserError ? e.message : fallback;
}

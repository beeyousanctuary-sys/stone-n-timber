export const DAILY_DESIGN_LIMIT_COPY = "You've made 3 designs today. Pick your favourite and send it to get your quote sooner, or come back tomorrow for more.";

/** The existing per-email daily cap, surfaced without mentioning the limit before it is hit. */
export function isDailyDesignLimit(message: string): boolean {
  return /too many requests from this email|please try again tomorrow/i.test(message);
}

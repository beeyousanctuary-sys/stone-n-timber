export const DAILY_DESIGN_LIMIT_COPY = "You've made 3 designs today. Pick your favourite and send it to get your quote sooner, or come back tomorrow for more.";

/** The existing per-email daily cap, surfaced without mentioning the limit before it is hit. */
export function isDailyDesignLimit(message: string): boolean {
  return /too many requests from this email|please try again tomorrow/i.test(message);
}

/** After this many designs for one email the client sees a nudge. They are never locked out. */
export const SOFT_NUDGE_AFTER = 9;

export const SOFT_NUDGE_COPY = "You've explored a lot — send your favourite for a free quote and our team will fine-tune it with you.";

/** Shown when the hidden per-IP daily backstop on generation is reached. */
export const IP_BACKSTOP_COPY = "You've explored a lot of designs today. Send your favourite for a free quote from our team, or come back tomorrow for more.";

export function isIpBackstop(message: string): boolean {
  return /explored a lot of designs today/i.test(message);
}

/** Server error code when the image service is refusing requests (quota, rate limit, overload). */
export const DESIGN_BUSY_CODE = 'design_busy';
export const DESIGN_BUSY_COPY = 'Our design studio is busy right now. Please try again in a minute.';

/** Shown when a design request hits the 120-second client timeout. */
export const DESIGN_TIMEOUT_COPY = "This is taking longer than expected. Please try again.";

/** Client-side cap so a design request never spins forever. */
export const DESIGN_REQUEST_TIMEOUT_MS = 120_000;

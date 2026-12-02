// A client sees the mason's price only after an admin approves it.
// src/lib/quoteFlow.ts clientCanSeeQuote must stay the same. The acceptance check compares them.

export function clientCanSeeQuote(status: string): boolean {
  return status === "approved" || status === "booked" || status === "approved_by_mason" || status === "deposit_paid" || status === "accepted_by_client";
}

/**
 * The business this install runs for. Defaults to D & D Auto Spa; the public live demo sets
 * BUSINESS_NAME (and optionally BUSINESS_ADDRESS / BUSINESS_PHONE) to a neutral name, so no
 * real business appears in it. Used in messages, e-mails, reports and passkey prompts.
 */
export const BUSINESS = {
  name: process.env.BUSINESS_NAME?.trim() || "D & D Auto Spa",
  address: process.env.BUSINESS_ADDRESS?.trim() ?? "431/D, Ihala Kosgama, Kosgama",
  phone: process.env.BUSINESS_PHONE?.trim() ?? "+94 71 969 7014",
} as const;

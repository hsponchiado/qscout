import { createHmac, timingSafeEqual } from "crypto";

export type UnsubscribeType = "reminders" | "nudges";

function secret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to build or verify unsubscribe tokens.");
  return key;
}

export function buildUnsubscribeToken(userId: string, type: UnsubscribeType): string {
  return createHmac("sha256", secret()).update(`${userId}:${type}`).digest("hex");
}

export function verifyUnsubscribeToken(userId: string, type: UnsubscribeType, token: string): boolean {
  const expected = buildUnsubscribeToken(userId, type);
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(token);
  if (expectedBuffer.length !== providedBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, providedBuffer);
}

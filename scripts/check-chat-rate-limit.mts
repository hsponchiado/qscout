// Run with: npx tsx scripts/check-chat-rate-limit.mts
// Calls the real /api/chat handler with every network call faked (Supabase, the
// catalogue, Gemini), so it runs offline and never touches the live project.
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key-for-chat-checks";
process.env.GEMINI_API_KEY = "test-gemini-key-for-chat-checks";
process.env.SITE_URL = "http://site.test";
process.env.CHAT_RETRIEVAL = "full";

import { POST } from "../app/api/chat/route.ts";
import { CHAT_USER_LIMIT, CHAT_WINDOW_SECONDS } from "../app/lib/auth-throttle.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });

let rpcResponse = () => json([{ allowed: true, retry_after_seconds: 0 }]);
let rpcCalls: Record<string, unknown>[] = [];
let geminiCalls = 0;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.includes("/auth/v1/user")) return json({ id: "user-1", aud: "authenticated", email: "a@queensu.ca" });
  if (url.includes("/rpc/check_auth_throttle")) { rpcCalls.push(JSON.parse(String(init?.body))); return rpcResponse(); }
  if (url === "http://site.test/api/scholarships") return json({ scholarships: [] });
  if (url.includes("generativelanguage.googleapis.com")) {
    geminiCalls++;
    return json({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: "hello" }] }] });
  }
  throw new Error(`unexpected network call: ${url}`);
};

async function send(messages: unknown) {
  rpcCalls = [];
  geminiCalls = 0;
  const response = await POST(new Request("http://site.test/api/chat", {
    method: "POST", headers: { authorization: "Bearer test-token" }, body: JSON.stringify({ messages }),
  }));
  return { response, body: await response.json() };
}
const valid = [{ role: "user", text: "Hi" }];

const allowed = await send(valid);
check("a message under the limit gets a reply", allowed.response.status === 200 && allowed.body.reply === "hello");
check(
  "the limit is counted once, per account, with the configured limit and window",
  rpcCalls.length === 1 && rpcCalls[0].p_identifier === "chat:user-1" &&
    rpcCalls[0].p_limit === CHAT_USER_LIMIT && rpcCalls[0].p_window_seconds === CHAT_WINDOW_SECONDS
);

rpcResponse = () => json([{ allowed: false, retry_after_seconds: 601 }]);
const blocked = await send(valid);
check("a message over the limit is rejected with 429", blocked.response.status === 429);
check("a rejected message never reaches Gemini", geminiCalls === 0);
check("the error says when to try again, rounded up", blocked.body.error.includes("11 minutes"));
check("Retry-After is set", blocked.response.headers.get("Retry-After") === "601");

const invalid = await send([]);
check("an invalid request spends no budget", invalid.response.status === 400 && rpcCalls.length === 0);

console.error = () => {}; // the fail-open path logs on purpose
rpcResponse = () => json({ message: "function not found" }, 404);
const open = await send(valid);
check("chat keeps working if the counter is unavailable", open.response.status === 200);

if (failures > 0) {
  console.log(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");

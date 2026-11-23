// Run with: npx tsx scripts/check-rag.mts
import { embeddingText, pickRetrieved, retrievalQuery, textHash } from "../app/lib/rag.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

check("embeddingText joins fields in order and skips empty audience",
  embeddingText({ title: "Dance Club Award", section: "Open to all students", audience: null, details: " For dancers. " }) ===
  "Dance Club Award\nOpen to all students\nFor dancers.");
check("embeddingText includes audience when present",
  embeddingText({ title: "T", section: "S", audience: "current", details: "D" }) === "T\nS\ncurrent\nD");

check("textHash is stable", textHash("abc") === textHash("abc"));
check("textHash is sha256 hex", /^[0-9a-f]{64}$/.test(textHash("abc")));
check("textHash changes with text", textHash("abc") !== textHash("abd"));

check("retrievalQuery uses last two user messages",
  retrievalQuery([
    { role: "user", text: "first" },
    { role: "assistant", text: "reply" },
    { role: "user", text: " tell me about Susan Anderson " },
    { role: "assistant", text: "reply 2" },
    { role: "user", text: "example of financial need?" },
  ]) === "tell me about Susan Anderson\nexample of financial need?");
check("retrievalQuery with one user message", retrievalQuery([{ role: "user", text: "hi" }]) === "hi");

const awards = [{ id: "a" }, { id: "b" }, { id: "c" }];
check("pickRetrieved keeps match order and drops unknown ids",
  JSON.stringify(pickRetrieved(awards, ["c", "zzz", "a"])) === JSON.stringify([{ id: "c" }, { id: "a" }]));
check("pickRetrieved with no matches is empty", pickRetrieved(awards, []).length === 0);

if (failures > 0) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nAll checks passed");

// Run with: npx tsx scripts/check-local-data-owner.mts
// Device-local scholarship answers must not carry over from one account to another on the same browser.
function fakeStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}
const g = globalThis as unknown as { window: { localStorage: ReturnType<typeof fakeStorage>; sessionStorage: ReturnType<typeof fakeStorage> } };
g.window = { localStorage: fakeStorage(), sessionStorage: fakeStorage() };
const { claimLocalScholarshipData } = await import("../app/lib/profile.ts");

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

const ANSWERS = "qscout-scholarship-specific-answers";
const ls = g.window.localStorage;

ls.setItem(ANSWERS, '{"ontario-indigenous-bursary":{"identify":"yes"}}');
claimLocalScholarshipData("user-a");
check("no owner yet: the signed-in account adopts existing answers", ls.getItem(ANSWERS) !== null);

claimLocalScholarshipData("user-a");
check("same account again: answers kept", ls.getItem(ANSWERS) !== null);

claimLocalScholarshipData("user-b");
check("different account: previous account's answers are cleared", ls.getItem(ANSWERS) === null);
check("different account: owner switches to the new account", ls.getItem("qscout-local-data-owner") === "user-b");

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");

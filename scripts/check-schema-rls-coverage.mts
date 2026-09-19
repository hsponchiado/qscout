// Run with: node scripts/check-schema-rls-coverage.mts
//
// Static regression guard for the most common Supabase auth mistake: adding
// a new table and forgetting to enable Row Level Security, or enabling it
// without an ownership-scoped policy. Parses supabase/schema.sql as text --
// it does not connect to a live database, so it can't catch drift between
// this file and whatever is actually deployed (see the security audit
// report for how that was verified live instead).
import { readFileSync } from "fs";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");

// Tables with no owner column, deliberately readable by anyone (shared
// catalogues). Their RLS policy is expected to be an unconditional "true"
// read policy, not an auth.uid() check. Adding a table here should be a
// conscious decision, not a default -- any table not listed here must have
// an auth.uid()-scoped policy instead.
const INTENTIONALLY_PUBLIC_TABLES = ["opportunities", "scholarships"];

// Tables with no owner column and no legitimate client-side access at all --
// server-only counters/state touched exclusively via the service-role client
// (which bypasses RLS). Their policy is expected to be an unconditional "false"
// deny-all, not an auth.uid() check or a public read.
const SERVICE_ROLE_ONLY_TABLES = ["auth_throttle"];

const tableNames = [...schema.matchAll(/create table (\w+)\s*\(/gi)].map((m) => m[1]);
check("found at least one table definition in schema.sql (parser sanity check)", tableNames.length > 0);

for (const table of tableNames) {
  const enableRlsPattern = new RegExp(`alter table ${table} enable row level security`, "i");
  check(`${table}: RLS is enabled`, enableRlsPattern.test(schema));

  const policyPattern = new RegExp(`create policy "[^"]+" on ${table} `, "i");
  const policyMatch = schema.match(new RegExp(`create policy "[^"]+" on ${table} [^;]*;`, "i"));
  check(`${table}: has at least one policy`, policyPattern.test(schema));

  if (INTENTIONALLY_PUBLIC_TABLES.includes(table)) {
    check(`${table}: is on the intentionally-public allowlist and its policy grants read access to anyone`, !!policyMatch && /using \(true\)/i.test(policyMatch[0]));
  } else if (SERVICE_ROLE_ONLY_TABLES.includes(table)) {
    check(`${table}: is on the service-role-only allowlist and its policy denies all client access`, !!policyMatch && /using \(false\)/i.test(policyMatch[0]));
  } else {
    check(`${table}: not on the public or service-role-only allowlist, so its policy must scope to auth.uid()`, !!policyMatch && /auth\.uid\(\)/i.test(policyMatch[0]));
  }
}

// Guard the allowlists themselves: every name on them must be a real table, so a
// typo or a since-removed table can't silently widen what "intentionally
// public" or "service-role-only" covers.
for (const name of INTENTIONALLY_PUBLIC_TABLES) {
  check(`public allowlist entry "${name}" matches a real table in schema.sql`, tableNames.includes(name));
}
for (const name of SERVICE_ROLE_ONLY_TABLES) {
  check(`service-role-only allowlist entry "${name}" matches a real table in schema.sql`, tableNames.includes(name));
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");

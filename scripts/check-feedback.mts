// Run with: npx tsx scripts/check-feedback.mts (plain "node" can't resolve feedback.ts's extensionless import of ./profile)
import { compareFeedbackPosts, mergeFeedbackPosts, type FeedbackPostRow } from "../app/lib/feedback.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const rows: FeedbackPostRow[] = [
  { id: "a", user_id: "user-1", author_name: "Alex", title: "Older, 2 votes", description: null, upvote_count: 2, created_at: "2026-01-01T00:00:00Z" },
  { id: "b", user_id: "user-2", author_name: "Bea", title: "Most votes", description: "detail", upvote_count: 5, created_at: "2026-01-02T00:00:00Z" },
  { id: "c", user_id: "user-1", author_name: "Alex", title: "Newer, 2 votes", description: null, upvote_count: 2, created_at: "2026-01-03T00:00:00Z" },
];

const result = mergeFeedbackPosts(rows, new Set(["b"]), "user-1");

check("sorts by upvote_count descending first", result[0].id === "b");
check("ties broken by created_at descending (newer first)", result[1].id === "c" && result[2].id === "a");
check("hasVoted is true only for the voted post", result.find((post) => post.id === "b")!.hasVoted === true);
check("hasVoted is false for posts not in the voted set", result.find((post) => post.id === "a")!.hasVoted === false && result.find((post) => post.id === "c")!.hasVoted === false);
check("isOwnPost is true when user_id matches currentUserId", result.find((post) => post.id === "a")!.isOwnPost === true && result.find((post) => post.id === "c")!.isOwnPost === true);
check("isOwnPost is false when user_id doesn't match currentUserId", result.find((post) => post.id === "b")!.isOwnPost === false);
check("field mapping: snake_case row becomes camelCase post", result.find((post) => post.id === "b")!.upvoteCount === 5 && result.find((post) => post.id === "b")!.authorName === "Bea");
check("compareFeedbackPosts matches mergeFeedbackPosts's own sort order", [...result].sort(compareFeedbackPosts).map((p) => p.id).join(",") === result.map((p) => p.id).join(","));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");

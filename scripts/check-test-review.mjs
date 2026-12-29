#!/usr/bin/env node
// Test review gate (STUDIO-551): whoever writes a test does not judge it.
// - a pull request that changes tests/ names who wrote the tests and who reviewed them,
//   and the two differ (the PR body comes in PR_BODY, so only CI checks it)
// Usage: node scripts/check-test-review.mjs <base-ref>
import { execFileSync } from "node:child_process";

const base = process.argv[2] ?? "origin/main";
const git = (...args) => execFileSync("git", args, { encoding: "utf-8" });
const changed = git("diff", "--name-only", `${base}...HEAD`).split("\n").filter(Boolean);
const problems = [];

const field = (body, label) =>
	(body.match(new RegExp(`^[-* ]*${label}:[ \\t]*(.*)$`, "im"))?.[1] ?? "").trim();

const body = process.env.PR_BODY;
if (body !== undefined && changed.some((f) => f.startsWith("tests/"))) {
	const author = field(body, "Tests written by");
	const reviewer = field(body, "Tests reviewed by");
	const broken = field(body, "Broken on purpose");
	if (!author) problems.push('The pull request does not say who wrote the tests ("Tests written by:").');
	if (!reviewer)
		problems.push('The pull request does not say who reviewed the tests ("Tests reviewed by:").');
	if (author && reviewer && author.toLowerCase() === reviewer.toLowerCase())
		problems.push(`The tests were written and reviewed by the same one (${author}).`);
	if (!broken)
		problems.push(
			'The pull request does not say where the code was broken to see a test fail ("Broken on purpose:").',
		);
}

if (problems.length) {
	console.error("Test review gate:\n");
	for (const p of problems) console.error(`  - ${p}`);
	console.error('\nSee CLAUDE.md ("Whoever writes a test does not judge it").');
	process.exit(1);
}
console.log("Test review gate: ok.");

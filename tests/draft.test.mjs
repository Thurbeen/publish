import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { SKILL_DIR, fencedBlocks, read } from "./helpers.mjs";

const forgeRef = read(path.join(SKILL_DIR, "references", "forge.md"));

function section(heading) {
  const start = forgeRef.search(new RegExp(`^## ${heading}$`, "m"));
  assert.ok(start !== -1, `forge.md has no "## ${heading}" section`);
  const next = forgeRef.indexOf("\n## ", start + 4);
  return forgeRef.slice(start, next === -1 ? undefined : next);
}

function bareTitle(title) {
  const filters = fencedBlocks(section("Drafts"), "jq");
  assert.equal(filters.length, 1, "the Drafts section must carry exactly one jq filter");
  return execFileSync("jq", ["-Rr", filters[0]], { input: title, encoding: "utf8" }).replace(/\n$/, "");
}

test("the title filter strips every draft prefix, however many were stacked", () => {
  for (const [given, expected] of [
    ["fix: keep one replica", "fix: keep one replica"],
    ["Draft: fix: keep one replica", "fix: keep one replica"],
    ["Draft: Draft: ⏪️ [dev] Let the PoC scale to zero", "⏪️ [dev] Let the PoC scale to zero"],
    ["draft:fix: lower case", "fix: lower case"],
    ["WIP: Draft: [Draft] (Draft) feat: all of them", "feat: all of them"],
    ["  [WIP] feat: leading space", "feat: leading space"],
    ["Drafting: a title that only starts like one", "Drafting: a title that only starts like one"],
    ["feat: Draft: in the middle stays", "feat: Draft: in the middle stays"],
  ]) {
    assert.equal(bareTitle(given), expected, `for ${JSON.stringify(given)}`);
  }
});

test("each adapter opens a draft with the bare title and lets the flag add the prefix", () => {
  for (const [heading, create] of [
    ["GitHub, through `gh`", /gh pr create --draft [^\n]*--title "<title>"/],
    ["GitLab, through `glab`", /glab mr create --draft [^\n]*--title "<title>"/],
  ]) {
    assert.match(section(heading), create, `${heading} has no draft create with the bare title`);
  }
});

test("each adapter marks a draft ready through the forge, not by editing the title", () => {
  assert.match(section("GitHub, through `gh`"), /gh pr ready <number>/);
  assert.match(section("GitLab, through `glab`"), /glab mr update <number> --ready/);
  for (const sh of fencedBlocks(forgeRef, "sh")) {
    assert.doesNotMatch(sh, /--title "(Draft|WIP)/i, "a command writes the draft prefix into the title itself");
    assert.doesNotMatch(sh, /mr update[^\n]*--draft/, "marking an open MR draft prefixes its title a second time");
  }
});

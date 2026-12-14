# Threadfan

[![Tests](https://github.com/ivannczai/threadfan/actions/workflows/test.yml/badge.svg)](https://github.com/ivannczai/threadfan/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/threadfan)](https://www.npmjs.com/package/threadfan)
[![Downloads](https://img.shields.io/npm/dm/threadfan)](https://www.npmjs.com/package/threadfan)
[![MIT](https://img.shields.io/badge/license-MIT-15634c)](https://github.com/ivannczai/threadfan/blob/main/LICENSE)

Count the subagents spawned by a Codex task, inspect the tree offline and fail a script if the task exceeds a descendant budget.

Node.js 22+. Zero dependencies. No network calls. Independent community tool.

## Try it

Run the synthetic demo with npm, or install the CLI globally with `npm install -g threadfan`.

```sh
npx --yes threadfan --demo --summary
```

Expected result:

```text
trees=1 agents=4 maxAgents=4 maxDepth=2 maxDirect=2 overLimit=0 incomplete=0 skipped=0
```

## Offline dashboard

![Threadfan mapping four descendants across two levels in a synthetic task](https://raw.githubusercontent.com/ivannczai/threadfan/main/docs/dashboard.png)

From a checkout of this repository (v0.3.0 or newer):

```sh
git clone https://github.com/ivannczai/threadfan.git
cd threadfan
node cli.js --demo --max-agents 5 --html demo-report.html
```

Open demo-report.html locally. Pick a tree and change the limit to explore different budgets. The report contains anonymized tree structure and counts. It omits IDs and transcripts. The graph draws up to 500 nodes per tree, while counts cover all nodes. Use a fresh filename for each report.

```sh
node cli.js "$HOME/.codex/sessions" --html local-report.html
node cli.js demo --max-agents 3
```

The final command intentionally exits with code 2.

```text
main | agents 4 | depth 2 | max direct 2 OVER
   main -> docs
   main -> tests
   tests -> linux
   tests -> windows
```

Two agents report to main. The tests agent spawned two more, so the task exceeded its budget. Threadfan checks recorded activity. It cannot stop agents.

## GitHub Action

Run after your task has written its session files on the runner. Requires Bash and Node.js 22+. Keep private logs out of source control and artifacts.

```yaml
- uses: actions/setup-node@v4
  with:
    node-version: 22
- uses: ivannczai/threadfan@v0.3.0
  with:
    directory: ./sessions
    max-agents: '8'
```

The action prints summary counts only. It fails on incomplete scans or when any root exceeds the budget. See the [workflow tests](https://github.com/ivannczai/threadfan/blob/main/.github/workflows/test.yml) for both cases of a budget check.

## Inspect local sessions

```sh
node cli.js "$HOME/.codex/sessions" --summary
node cli.js "$HOME/.codex/sessions" --max-agents 10
node cli.js "$HOME/.codex/sessions" --root YOUR_THREAD_ID --json
```

Adjust the directory for a custom CODEX_HOME. Include all relevant session files. Missing children cannot be detected. Select any thread as a subtree with --root.

| JSON field | Meaning |
| --- | --- |
| agents | Unique descendants across all levels, excluding the root |
| depth | Longest visible chain of edges |
| peak | Largest direct child count of any single thread |
| over | Descendants strictly exceed the per-root limit |
| incomplete | Missing root metadata or skipped file in the scan |

Exit 0 means the scan completed within any configured limits. Exit 2 means at least one tree exceeded its budget. Exit 1 takes precedence for incomplete scans, invalid input and inconsistent metadata. JSON is an array of trees on stdout by default. Diagnostics go to stderr.

Use `--summary` to omit all IDs. With `--json` it returns one object. The summary counts trees, total descendants, the largest descendant count, deepest chain, largest direct child count, trees over budget, incomplete trees and skipped files. A skipped file marks every reported tree incomplete because its parent is unknown.

**Help validate real sessions.** Pick a task where you know how many agents ran. Run `node cli.js "$HOME/.codex/sessions" --root YOUR_THREAD_ID --summary`. Compare the agents count to your expectation. [Report a mismatch](https://github.com/ivannczai/threadfan/issues/new?template=compatibility.md) with counts only.

## Privacy and limits

Threadfan walks .jsonl files recursively and parses only the first line (under 2 MiB). It expects session_meta with payload.id and reads payload.source.subagent.thread_spawn.parent_thread_id. Later copied metadata is ignored. Forks without spawn links are separate roots. Repeated IDs count once. Cycles and conflicting parents fail the scan.

Detailed output includes thread IDs. Use summary mode before sharing. No transcripts are printed or uploaded. Older or changed formats may lack links and undercount agents. Counts do not measure concurrency, tokens or billing. Automated tests use synthetic fixtures.

Background: [Codex metadata](https://github.com/openai/codex/blob/main/codex-rs/thread-store/src/types.rs) and [forked histories](https://github.com/ccusage/ccusage/issues/897).

Run `npm test` to verify changes. [Roadmap and call for testers](https://github.com/ivannczai/threadfan/issues/1) · [Starter tasks](https://github.com/ivannczai/threadfan/labels/good%20first%20issue) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

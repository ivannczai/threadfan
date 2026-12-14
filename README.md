# Threadfan

Count the subagents spawned by a Codex task, inspect the tree offline and fail a script if the task exceeds a descendant budget.

Node.js 22+. Zero dependencies. No network calls. Independent community tool.

## Try it

```sh
git clone https://github.com/ivannczai/threadfan.git
cd threadfan
node cli.js demo --max-agents 3
```

This synthetic example intentionally exits with code 2.

```text
main | agents 4 | depth 2 | max direct 2 OVER
   main -> docs
   main -> tests
   tests -> linux
   tests -> windows
```

Two agents report to main. The tests agent spawned two more, so the task exceeded its budget. Threadfan checks recorded activity. It cannot stop agents.

## Inspect local sessions

```sh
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

Exit 0 means the scan completed within any configured limits. Exit 2 means at least one tree exceeded its budget. Exit 1 takes precedence for incomplete scans, invalid input and inconsistent metadata. JSON is an array of trees on stdout. Diagnostics go to stderr.

## Privacy and limits

Threadfan walks .jsonl files recursively and parses only the first line (under 2 MiB). It expects session_meta with payload.id and reads payload.source.subagent.thread_spawn.parent_thread_id. Later copied metadata is ignored. Forks without spawn links are separate roots. Repeated IDs count once. Cycles and conflicting parents fail the scan.

Output includes thread IDs. Redact them before sharing. No transcripts are printed or uploaded. Older or changed formats may lack links and undercount agents. Counts do not measure concurrency, tokens or billing. Initial tests use synthetic fixtures.

Background: [Codex metadata](https://github.com/openai/codex/blob/main/codex-rs/thread-store/src/types.rs) and [forked histories](https://github.com/ccusage/ccusage/issues/897).

Run `npm test` to verify changes. [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

---
name: design-browse
description: Browse the local registry of past design runs. Invoke when the user runs /design-browse or asks to see past DESIGN.md generations, with an optional brand filter.
---

# design-browse — list past design runs

Runs are archived to `~/.design/registry.jsonl` as JSONL — one line per run from the `/design` ensemble pipeline.

## Process

Parse the user's arguments (any of: `--brand <slug>`, `--limit N`) and pass them through to:

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/registry-browse.mjs [flags]
```

The script prints an aligned table with columns: `WHEN MODE BRAND PAGES DARK DUR OUTPUT`.

Show the raw stdout to the user verbatim — it's already formatted for terminal display.

If the user asks follow-up questions like "open the stripe one from last week" or "show me the diff between these two", read the `output_dir` field from matching entries and use `Read` / `Bash` to show the relevant `DESIGN.md` or a diff.

## Notes

- Sorted newest-first by `timestamp`.
- If no entries: print "No design runs recorded yet."
- `--format json` is supported for programmatic access; use it if the user asks for structured output.
- The registry is append-only — deleting runs is manual (edit `~/.design/registry.jsonl` directly).

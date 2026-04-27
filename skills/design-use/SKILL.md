---
name: design-use
description: Load an archived brand's DESIGN.md into the current project and register a design-system skill so downstream agents automatically follow it. Invoke when the user runs /design-use <brand> [version] or asks to "apply" / "use" a brand's design system.
---

# design-use — Load a brand's DESIGN.md into this project

Parse `$ARGUMENTS` as `<brand> [version]`. Missing brand → error, suggest `/design-browse` to see archived brands.

## Process

1. **Check for existing load.** If `<project-root>/.design.json` exists, read it and tell the user what's currently loaded (`design`, `version`, `mode`, `source_url`). Ask them to confirm replacement before continuing. On user confirmation, pass `--force` to the CLI.

2. **Run the loader CLI** from the project root:
   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/use-brand.mjs <brand> [--version <version>] [--force]
   ```
   The CLI looks up the brand in `~/.design/registry.jsonl`, resolves the newest matching run (or a version-match), and:
   - Copies `DESIGN.md` and any existing `preview.html` / `preview-dark.html` into the project root.
   - Creates `.claude/skills/design-system/SKILL.md` with a standard prompt that instructs downstream agents to read `DESIGN.md` before any UI work.
   - Writes `.design.json` at the project root capturing `{design, version, mode, imported_at, source_url, registry_path}`.
   - Prints a JSON summary to stdout.

3. **Exit codes you may see:**
   - `0` — success
   - `2` — bad usage (missing brand, nonexistent project dir)
   - `3` — no matching brand in registry, or registry entry points at a missing output directory
   - `4` — `.design.json` already exists and `--force` was not set (you handle this in step 1)

4. **Report back to the user, concisely:**
   - Which design was loaded (brand + mode + version)
   - Which files were copied (the `copied` array from the CLI output)
   - That `.claude/skills/design-system/SKILL.md` is in place — they don't need to do anything else, their agents will reference it automatically
   - A one-line reminder that they can switch with `/design-use <other-brand>` (which will prompt for overwrite)

## Edge cases

- **Brand lookup is a substring match on the `brand` field, newest-first by timestamp.** `/design-use clickhouse` matches `clickhouse.com`. If multiple brands match, the newest wins — tell the user which one was chosen.
- **Version is a substring of `run_id`.** Common patterns: `/design-use stripe.com ensemble` picks the newest ensemble run for stripe.com; `/design-use stripe.com 20260414` picks a run from that date.
- **Registry entry pointing at a deleted output_dir** means the archive was moved or cleaned up after the run. Surface the path to the user so they can re-run `/design <url>` or move the directory back.

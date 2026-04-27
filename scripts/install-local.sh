#!/usr/bin/env bash
# install-local.sh — install design as user-scope Claude Code skills.
#
# Why this script instead of `/plugin install`?
#   The plugin/marketplace flow isn't finding locally-cloned marketplaces in
#   this Claude Code build. User-scope skills (~/.claude/skills/) work
#   reliably, but they don't expand ${CLAUDE_PLUGIN_ROOT} — so we substitute
#   the literal path at install time.
#
# Re-run whenever you edit any SKILL.md in the source repo.

set -euo pipefail

SRC_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
USER_SKILLS="$HOME/.claude/skills"
SKILLS=(design design-browse design-use)

mkdir -p "$USER_SKILLS"

echo "Installing design skills from $SRC_ROOT → $USER_SKILLS"

for skill in "${SKILLS[@]}"; do
  src="$SRC_ROOT/skills/$skill/SKILL.md"
  dst_dir="$USER_SKILLS/$skill"
  dst="$dst_dir/SKILL.md"

  if [ ! -f "$src" ]; then
    echo "  ! $skill: source missing at $src (skipping)"
    continue
  fi

  mkdir -p "$dst_dir"
  sed "s|\${CLAUDE_PLUGIN_ROOT}|$SRC_ROOT|g" "$src" > "$dst"
  echo "  ✓ $skill"
done

echo ""
echo "Installed. In Claude Code, run /reload-plugins (or restart) and these become available:"
echo "  /design <url> [output-dir]"
echo "  /design-browse [--brand X] [--limit N]"
echo "  /design-use <brand> [version]"
echo ""
echo "Source path substituted: \${CLAUDE_PLUGIN_ROOT} → $SRC_ROOT"

# design

Capture any brand's design system from its live URL. Get a `DESIGN.md` — a machine-readable contract that any AI tool (or human) can follow to produce on-brand UI.

---

## The problem

AI tools generate UI that looks generic. The colors are off. The type is off. The spacing is off. Brand-specific rules — "yellow is one-per-viewport," "all CTAs use this exact pill radius" — never make it into the output.

`design` reads a live brand site, runs three specialist analysts in parallel against the captured pages, and synthesizes a single 9-section `DESIGN.md` that another agent can use as a hard contract.

## Same HTML. Different DESIGN.md.

The same neutral source page restyled by two different `DESIGN.md` files. Every brand rule — colors, type, weight, tracking, shadows, guardrails — comes from what the captured site actually does, not from prompted guesses.

<table>
<tr>
<th align="left">Neutral source</th>
<th align="left">→ ClickHouse</th>
</tr>
<tr>
<td><img src="docs/screenshots/neutral-hero.png" alt="Neutral source page" width="100%" /></td>
<td><img src="docs/screenshots/clickhouse-hero.png" alt="ClickHouse-branded page" width="100%" /></td>
</tr>
<tr>
<th align="left">Neutral source</th>
<th align="left">→ one.com</th>
</tr>
<tr>
<td><img src="docs/screenshots/neutral-hero.png" alt="Neutral source page" width="100%" /></td>
<td><img src="docs/screenshots/onecom-hero.png" alt="one.com-branded page" width="100%" /></td>
</tr>
</table>

## Install

```bash
# From the marketplace
claude plugin marketplace add BuildThisOne/marketplace
claude plugin install design@buildthisone

# Or clone locally
git clone https://github.com/BuildThisOne/design.git
cd design && npm install && npx playwright install chromium
bash scripts/install-local.sh
```

## Usage

```bash
# 1. Capture the brand
/design https://stripe.com
```

This writes `~/.design/brands/stripe.com/DESIGN.md` into a local registry. From there you have two ways to apply it.

### Two ways to apply a captured brand

| | `/design-use <brand>` | `/reslop [brand]` |
|---|---|---|
| **Use when** | You're building **new** UI and want every future AI request to follow the brand | You have **existing** code that needs to look like the brand right now |
| **What happens** | Copies `DESIGN.md` into the project root + installs a `design-system` skill at `.claude/skills/` so downstream agents read it before writing code | Generates a single CSS overlay file (`<brand>-theme.css`) you load after your existing CSS via one `<link>` tag. Your stylesheets stay untouched; only the markup gains one extra reference. |
| **Result** | "AI writes brand-aware code from now on" | "The site looks like the brand — one new file, one `<link>` tag, existing CSS untouched" |
| **Cost** | Instant | One closed-loop refactor run |
| **Companion plugin** | This plugin — built in | [reslop](https://github.com/BuildThisOne/reslop) — separate install |

```bash
# Path A — load brand context for new AI work
/design-use stripe.com
# Now every Claude request in this project reads DESIGN.md first

# Path B — restyle existing CSS via an overlay (requires reslop plugin)
/reslop stripe.com
# Produces static/css/stripe-theme.css. Add one <link> tag after your existing CSS.
```

## What you get

A single `DESIGN.md` at `~/.design/brands/<slug>/DESIGN.md` with nine sections:

1. **Visual Theme & Atmosphere** — the brand's personality in prose
2. **Color Palette & Roles** — every color, grouped by function (surface / text / accent / inversion / borders / shadow)
3. **Typography Rules** — font families with public-CDN fallbacks, full type scale, tracking discipline
4. **Component Stylings** — buttons, cards, inputs, nav, plus distinctive components flagged `[CSS-only]` / `[HTML-required]` / `[JS-required]`
5. **Layout Principles** — spacing, grid, containers, base unit
6. **Depth / Elevation** — shadow recipes mapped to a fixed CSS variable contract (`--shadow-sm`, `--shadow-md`, `--shadow-lg`, `--shadow-card`, `--shadow-glow`)
7. **Design Guardrails** — hard rules the brand enforces (priority orders for budget rules, theme strategy directive)
8. **Responsive Behavior** — breakpoints, type-scale shifts, layout adaptations
9. **Agent Prompt Guide** — a paste-ready CSS variable contract + per-recipe prompts that any AI tool can drop into its system prompt verbatim

Plus `preview.html` (and `preview-dark.html` for dual-mode brands), a per-page color/type/component analysis, and a registry entry under `~/.design/registry.jsonl`.

## Commands

| Command | What it does |
|---|---|
| `/design <url>` | Capture a brand into a `DESIGN.md` (3 parallel specialists + Opus ensemble synthesis) |
| `/design-use <brand>` | Load a captured design system into the current project — drops `DESIGN.md` at the project root and installs a `design-system` skill so downstream agents read it before any UI work |
| `/design-browse` | List all captured designs from the local registry |

## How it works

```
URL → Page scout (Haiku) → Playwright scrape (parallel) → Dark-mode probe →
3 Specialist analysts in parallel (Color · Typography · Components) →
Opus ensemble synthesis → DESIGN.md + preview.html
```

The page scout picks 4–6 design-representative pages. A deterministic Playwright scrape captures HTML, computed CSS, screenshots, dominant colors, and a runtime effects probe (mouse / scroll listeners, IntersectionObservers, animation libs, custom cursors). A dark-mode probe detects whether the brand has a real dual-theme system.

Then three Sonnet specialists run in parallel against the same cached data — one goes deep on color and surface, one on typography and layout, one on components and interactions. Opus synthesizes their three outputs into a single contract, cross-checking dominant colors against the actual hero crop (so a brand with a dark footer that aggregates to the highest pixel volume doesn't accidentally get declared a dark-hero brand).

## Companion: reslop

Captured a brand and want to apply it to existing code? See [reslop](https://github.com/BuildThisOne/reslop) — the companion plugin that produces a CSS overlay file from a `DESIGN.md`. Add one `<link>` tag after your existing styles and the project takes on the brand. Your CSS stays untouched.

## Contributing

Issues and PRs welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT.

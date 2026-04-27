---
name: design
description: Ensemble URL → DESIGN.md pipeline. Runs 3 parallel Sonnet specialists (color/surface, typography/layout, components/interactions) against the same cached scrape data, then Opus synthesizes an ensemble DESIGN.md that takes the best of all three. Invoke when the user runs /design <url> [output-dir].
---

# design — Ensemble URL → DESIGN.md pipeline

You are the orchestrator. The pipeline runs the shared stages 1–4 (bootstrap, scout, scrape, dark probe) once, then replaces the single-analyst stage 5 with **three parallel specialist run orchestrators** each producing their own complete DESIGN.md. Stage 6 is your ensemble synthesis — section-by-section, taking each specialist's deepest contribution.

## Arguments

- `$ARGUMENTS` → `<url> [output-dir]`. If `output-dir` is missing, use cwd.
- Reject the run with a clear error if the URL is not `http(s)://…` or the output dir does not exist.
- Generate at the start: `RUN_ID=run-$(date +%Y%m%d-%H%M%S)-ensemble-$(openssl rand -hex 4)`. Record a start timestamp for `duration_ms` at the end.

## Layout

- Cache: `<output-dir>/.design-cache/<slug>/` where `slug` is the hostname without `www.`
- Specialist outputs:
  - `<output-dir>/DESIGN-color.md`
  - `<output-dir>/DESIGN-type.md`
  - `<output-dir>/DESIGN-component.md`
  - `<output-dir>/analysis-color/<page>.json` (per-page color analyses)
  - `<output-dir>/analysis-type/<page>.json`
  - `<output-dir>/analysis-component/<page>.json`
- Final outputs:
  - `<output-dir>/DESIGN.md` (the ensemble)
  - `<output-dir>/preview.html` (+ `preview-dark.html` if dual-mode)
  - `<output-dir>/design-meta.json` (registry metadata)

If any of the final outputs already exist, ask the user before overwriting.

## Stage 1 — Bootstrap

1. If `${CLAUDE_PLUGIN_ROOT}/node_modules` is missing, run:
   ```
   cd ${CLAUDE_PLUGIN_ROOT} && npm ci --omit=dev
   ```
2. If `~/.cache/ms-playwright/chromium-*` is missing, run:
   ```
   cd ${CLAUDE_PLUGIN_ROOT} && npx playwright install chromium
   ```
3. Create the cache directory: `mkdir -p <output-dir>/.design-cache/<slug>`.

If any step fails, abort with the underlying error surfaced to the user.

## Stage 2 — Haiku scout

Dispatch a single Haiku subagent to pick 4–6 design-representative pages:

```
Agent(subagent_type: general-purpose, model: haiku,
      description: "design page index scout",
      prompt: """
You are scouting a brand URL to pick the 4–6 most design-representative pages.

Root URL: <url>

Tools you may use: Bash (curl, grep, awk), WebFetch (read-only). Do NOT open a browser.

Keyword seed list: products, solutions, pricing, features, about, company, news,
  press, blog, docs, investor, governance, people, leadership, board, history,
  careers, contact. Synonyms: product ~ solutions ~ features; company ~ about;
  press ~ blog ~ news; leadership ~ people ~ team ~ board; documentation ~ docs.

Steps:
  1. curl the homepage HTML and `<root>/sitemap.xml` (ignore if missing).
  2. Extract all <a href> links from the homepage <nav> and <footer> sections.
  3. Score each candidate path: +10 for exact segment match against a seed keyword,
     +6 for exact label match, +3 for substring label match, +2 per synonym hit.
  4. Dedupe by normalized path. Prefer pages with distinct purpose over sibling
     blog posts. Drop anchors-only links, mailto:, tel:, off-domain, and assets.
  5. Pick up to 6 URLs. ALWAYS include the root ("/"). Prefer design-rich pages
     (pricing, product/features, about, docs landing). When keywords miss entirely,
     fall back to the top-5 most-linked internal paths from the nav.

Prefer pages with rich visual variety — stats displays, customer logo walls,
testimonials, pricing-tier grids, comparison blocks, product feature showcases.
Deprioritize nav-heavy index pages, infinite feed listings, long-form article
pages, and pages whose main content is a form or a legal text wall. A good
design-representative page shows multiple distinct component types in one
viewport.

Return: a single JSON array of objects {path, reason}. No prose. No markdown. No
backticks. Example: [{"path":"/","reason":"homepage"},{"path":"/pricing","reason":"keyword: pricing"}].
""")
```

Parse the returned JSON. Resolve each `path` to an absolute URL using the root. Call this the **page list**.

## Stage 3 — Scrape (parallel, deterministic)

In ONE message, fire N Bash tool calls in parallel (one per page):

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/scrape.mjs <page-url-i> <output-dir>/.design-cache/<slug>/<page-slug-i>/light
```

Compute `<page-slug-i>` from the URL path using:
```
node -e "import('${CLAUDE_PLUGIN_ROOT}/lib/slug.mjs').then(m => process.stdout.write(m.pathToSlug(process.argv[1])))" "<path>"
```

When all N calls return:
- If ≥ half failed (exit ≠ 0), abort with a summary of which pages failed and why (read each `error.json`).
- Otherwise continue with the subset that succeeded.

## Stage 4 — Dark probe

1. Run a dark-mode scrape against the root only:
   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/scrape.mjs <root-url> <cache>/<root-slug>/dark --color-scheme=dark
   ```
2. Compare dominant colors:
   ```
   node ${CLAUDE_PLUGIN_ROOT}/scripts/detect-dark.mjs \
     <cache>/<root-slug>/light/dominant-colors.json \
     <cache>/<root-slug>/dark/dominant-colors.json
   ```
   stdout is either `light-only` or `dual`.
3. If `dual`: fire another parallel scrape wave for every picked URL with `--color-scheme=dark`, writing to `<cache>/<page-slug>/dark`.

## Stage 5 — Three Sonnet specialist run orchestrators (parallel)

Dispatch all three IN ONE MESSAGE with `run_in_background: true`. Each is an independent `Agent` call with `model: "sonnet"`, `subagent_type: "general-purpose"`. Each reads all 6 page packages directly from disk — do NOT pre-load them into your context.

Use these three prompts verbatim, substituting `<CACHE_PATH>` with the absolute path to `<output-dir>/.design-cache/<slug>/` and `<OUTPUT_DIR>` with the absolute `<output-dir>`.

### Run A — "Color & Surface Specialist"

```
You are the Color & Surface Specialist run orchestrator for a design ensemble experiment.

Your role: analyze the 6 cached page packages at <CACHE_PATH>{root,...}/light/ and
produce a COMPLETE 9-section DESIGN.md — go exhaustively deep on color and surface.
Other specialists are covering typography/layout and components in parallel; you
don't see their work. Be the authoritative voice on color, surface, elevation,
and shadow.

Specialist brief:
> You are a color and surface specialist. Go extra deep on: every distinct color
> value you can find (don't skip low-usage tinted variants — olive, warm, cool
> tints matter). Map the full surface/elevation stack from darkest to lightest.
> Identify gradient usage, transparency/alpha patterns, backdrop-filter usage.
> Note where colors have warm vs cool undertones. Track CSS custom property
> color tokens and their resolved values. For borders, distinguish tinted
> borders from pure neutral borders — this is a critical brand signal. Capture
> shadow colors precisely including rgba values. Your color section should be
> exhaustive.

Per page, read: meta.json, html.html, computed.json, variables.json,
dominant-colors.json. Do NOT read screenshot.png.

Rules:
- Preserve warm/olive/tinted darks as separate palette entries (R≈G with B lower
  than (R+G)/2 by at least 20). NEVER merge these with pure neutrals.
- Map the full surface stack darkest → lightest.
- Catalog shadows verbatim from boxShadow values. Tier them: Flat, Ambient,
  Elevated, Floating, Floating Deep, Inset, Neon Glow (Hard/Spread/Bloom).
- Track every CSS custom property that resolves to a color (from variables.json).
- Identify alpha/transparency patterns and backdrop-filter usage.

Write a COMPLETE 9-section DESIGN.md to <OUTPUT_DIR>/DESIGN-color.md.
Structure: Section 2 (Colors) and Section 6 (Elevation) are your deep sections.
Sections 3, 4, 5, 8 can be brief-but-valid. Section 7 emphasizes color/surface
guardrails. Section 9 is a paste-ready snippet optimized for color accuracy.

Validate the result:
  node -e "import('/opt/design/lib/design-md.mjs').then(m => { const md = require('fs').readFileSync('<OUTPUT_DIR>/DESIGN-color.md','utf8'); const v = m.validateDesignMd(md); console.log(JSON.stringify(v)); process.exit(v.ok?0:1); })"
If invalid, fix and retry up to 2x.

Also write per-page color analyses to <OUTPUT_DIR>/analysis-color/<page>.json
with schema: {page, colors:[{hex,usage_count,role_guess,undertone,found_in}],
gradients:[], alpha_patterns:[], shadows:[]}.

Report back:
- Distinct colors catalogued (count)
- Tinted-dark brand colors preserved (count)
- Shadow tiers identified
- Validation result
- 3-5 specific findings a generalist would miss
```

### Run B — "Typography & Layout Specialist"

```
You are the Typography & Layout Specialist run orchestrator.

Your role: analyze the 6 cached page packages and produce a COMPLETE 9-section
DESIGN.md — go exhaustively deep on typography and layout. Other specialists
cover color and components in parallel.

Specialist brief:
> You are a typography and layout specialist. Go extra deep on: every font-family
> actually loaded and used (check @font-face, CSS custom properties, computed
> values — don't assume). Map the complete type scale with exact px, weight,
> line-height, and letter-spacing for every distinct text role. Note where
> tracking/kerning is applied vs normal — the exceptions matter. For layout:
> measure actual spacing values, grid structures, container widths, section
> padding rhythms. Identify the base grid unit. Note responsive breakpoints
> from media queries or Tailwind classes. Your typography and layout sections
> should be exhaustive.

Per page, read: computed.json (all font/layout fields), variables.json,
html.html (grep for @font-face, font-family:, url(...woff2), Tailwind sm:/md:/
lg:/xl:/2xl: classes, max-w-, container, px-, py-). Ignore dominant-colors.json
and screenshot.png.

Rules:
- Harvest every distinct (fontFamily, fontSize, fontWeight, lineHeight,
  letterSpacing) tuple. Cluster into type roles across all 6 pages.
- Cite exceptions — letter-spacing ≠ normal is rare. Find and document every
  tracked case.
- Resolve Next.js loader tokens (__Inter_d1b8ee → Inter, etc.).
- Infer base grid unit, container widths, grid structures.
- Enumerate responsive breakpoints (including any custom ones like md-mid).
- Document per-component responsive behavior and type-scale shifts by breakpoint.

Write COMPLETE 9-section DESIGN.md to <OUTPUT_DIR>/DESIGN-type.md.
Sections 3 (Typography), 5 (Layout), 8 (Responsive) are your deep sections.
Sections 2, 4, 6 can be brief-but-valid.

Validate (same as Run A with path DESIGN-type.md). Fix+retry up to 2x.

Write per-page type analyses to <OUTPUT_DIR>/analysis-type/<page>.json:
{page, fonts_loaded:[], type_tuples:[{family,size,weight,line_height,tracking}],
 layout:{containers,grids,padding_rhythm}, breakpoints:[]}

Report back: font families identified (with loader tokens resolved), type tuples
count → roles after clustering, breakpoints identified, base grid unit,
validation result, 3-5 findings a generalist would miss.
```

### Run C — "Component & Interaction Specialist"

```
You are the Component & Interaction Specialist run orchestrator.

Your role: analyze the 6 cached page packages and produce a COMPLETE 9-section
DESIGN.md — go exhaustively deep on components, variants, states, and
distinctive brand patterns.

Specialist brief:
> You are a component and interaction specialist. Go extra deep on: every
> distinct UI component pattern — buttons (all variants including hover/active/
> disabled/focus states), cards (all variants), inputs, nav patterns, dropdowns,
> modals, banners. For each component, capture: bg, fg, border, radius, padding,
> shadow, font spec, and all state changes. Look hard for DISTINCTIVE components
> — patterns unique to this brand that wouldn't appear on a generic SaaS site.
> Unusual hover effects (3D tilt, glow), decorative elements (skewed highlights,
> dot-grid overlays), branded chrome (terminal mocks, traffic lights), oversized
> metric displays, logo treatment patterns.

Per page, read html.html heavily (grep for class patterns like styles_button__*,
cui-card, tilted-yellow, bg-primary-300, border-primary-600, flip-selection,
yellow-shadow, marketplace-, comparison-, logo-wall-, stat-) and computed.json.
Ignore dominant-colors.json, variables.json (less relevant here), screenshot.png.

Rules:
- For each component enumerate all observable states (default, hover, active,
  focus, disabled) via :hover pseudo-class rules and hover:/active:/focus:/
  disabled: Tailwind prefixes.
- Over-report distinctive components rather than miss them. The ensemble
  synthesis downstream will filter.
- Give each distinctive component a name + one-sentence what_makes_it_unique +
  CSS signature + key properties.

Write COMPLETE 9-section DESIGN.md to <OUTPUT_DIR>/DESIGN-component.md.
Section 4 (Components) is your deep section — include a "Distinctive Components"
subsection with named entries. Sections 2, 3, 5, 8 can be brief-but-valid.
Section 6 can cover component-level shadows + interaction-state elevation.

Validate (same). Fix+retry up to 2x.

Write per-page component analyses to <OUTPUT_DIR>/analysis-component/<page>.json:
{page, components:[{kind,selector_signature,bg,fg,border,radius,padding,shadow,
 font,states:{hover,active,focus,disabled},distinctive:bool,
 what_makes_it_unique}]}

Report back: total components catalogued, number distinctive, button variants
and total state combinations, card variants, validation result, 3-5 findings a
generalist would miss.
```

Dispatch all three in one message with `run_in_background: true`. Wait for all three completion notifications before proceeding to Stage 6.

If one or more specialists return BLOCKED or produce an invalid DESIGN.md after retries: abort the ensemble and surface the specialist failure to the user.

## Stage 6 — Opus ensemble synthesis (you)

You read the three DESIGN-*.md files and synthesize `<OUTPUT_DIR>/DESIGN.md` section-by-section. The rule is: each section takes primarily from its specialist source, augmented by the other two. The output is the contract for a downstream agent restyling an existing page using ONLY this file — so every ambiguity the document doesn't resolve becomes a guessing game. Resolve them here.

### Pre-synthesis cross-check — "dominant color ≠ hero color"

Pixel-volume dominance aggregates across the whole page length. A hero may be a small fraction of page height while dark footers + CTA bands + one inverted feature section add up to more total pixels. **Never declare the hero / opening-viewport surface color from aggregate `dominant-colors.json` or from which color a specialist labelled "highest-volume".** Cross-check the actual top of the page first.

Required before writing §1 atmosphere, §2.1 / §2.6 (color tiers), §6.1 (surface stack), and the §9 paste snippet:

1. Open `<cache>/root/light/screenshot.png` — the one the pipeline already saved — with the Read tool. Inspect only the **top ~20vh crop** (roughly the first 160 px of a 1440×900 capture, more in a taller capture). That crop is the hero. Whatever colour dominates THAT crop is the hero surface — not the color with the largest pixel count in the whole image.
2. Do the same quick check for at least one other picked page's screenshot (e.g. a product or pricing page). If hero surfaces differ across pages (root = cream, product = mint), §1 should name ALL valid hero variants rather than pick one.
3. Declare the hero color explicitly in §1's opening paragraphs. One-line rule: if the aggregated-dominant color and the hero-crop color disagree, the **hero-crop color wins for "hero" placement** and the aggregate color gets labelled as "inverted sections, footer, mid-page panels" — never "hero blocks."
4. In §2.1 / §2.6 entries, distinguish "opening-viewport surface" from "aggregated pixel-volume" explicitly. If a dark brand color has highest pixel volume but the hero is light, write it like this:
   ```
   Forest Deep (#002510) — Inverted section background (CTA bands, one inverted
   feature panel, footer bottom). Second-largest pixel volume only because those
   sections add up in aggregate. NOT the hero surface — see §2.6 for hero.
   ```
5. In §6.1 surface stack, tag which levels are hero candidates (e.g. "Level 7 — Hero (warm) / editorial section") and which are inverted-section-only (e.g. "Level 1 — Inverted section, NOT hero").
6. The §9 paste-ready snippet must segregate **`HERO / DEFAULT PAGE CANVAS — LIGHT surfaces`** from **`INVERTED SECTIONS ONLY`** (or the reverse, if the brand actually has a dark hero). List the hero tier first so a downstream restyle agent paints hero-first, inversions-second.
7. Also provide a dedicated "Hero" recipe and a separate "Inverted section" recipe in the §9 Quick Recipes — do NOT share one "Hero with dot-grid" block that could be read either way.

Failure mode this prevents: a downstream restyle agent reads "`#002510` — primary dark section background — hero blocks" and paints the hero Forest Deep. The brand's actual surface rhythm inverts. This happened once on one.com; never again.

If a specialist explicitly declared the wrong hero color, override their claim here — the synthesizer is the last line of defence. Note the override in your synthesis reasoning (but not in the DESIGN.md itself).

1. **Section 1 — Visual Theme & Atmosphere.** Synthesize from all three. The color specialist has surface insights (warm vs cool darks), the type specialist has the voice-through-typography angle, the component specialist has the component vocabulary dual-identity observation. 3–5 paragraphs + "Key Characteristics" bullets.

2. **Section 2 — Color Palette & Roles.** Primarily from `DESIGN-color.md`. Then scan `DESIGN-type.md` and `DESIGN-component.md` for any colors they reference that the color specialist didn't catalog (rare but possible — e.g., hljs syntax tokens inside code blocks). Append those. Keep color-specialist's grouping (Brand Yellow Family / Surface Stack / Borders / Neutral Scale / Utility / Status / Code Syntax / Shadow Colors).

3. **Section 3 — Typography Rules.** Primarily from `DESIGN-type.md`. Cross-check font discoveries against the other two (e.g., if component-specialist mentions hljs GitHub Dark, note it as the code block theme). Keep type-specialist's hierarchy table intact.

   **Required subsection — `### Font Availability`:** list each font actually loaded on the site and where a downstream agent can get it. Columns: `Font | Role | Source | Fallback`. Fill `Source` with one of:
   - `Google Fonts: <CSS @import URL>` — if available there
   - `Public CDN: <URL>` — e.g. Bunny Fonts, Fontsource, jsDelivr
   - `Self-hosted: <original woff2 filename>` — if detected in @font-face
   - `Proprietary / no public CDN` — if the font is licensed (Gellix, Basier, etc.)

   For every `Proprietary` row, the `Fallback` cell MUST name 1–2 visually-similar fonts that ARE publicly available, and the CSS `@import` or `<link>` URL to load them. Examples: geometric sans at weight 500–600 → `DM Sans` or `Outfit`; rounded editorial display → `Fraunces` or `Instrument Serif`; tight-stack display with negative tracking → `Satoshi` or `Space Grotesk`. Pick the closest visual match for this brand, not a generic default.

4. **Section 4 — Component Stylings.** Primarily from `DESIGN-component.md`. Cross-reference color values against the color-specialist's final palette (if component says `border #4f5100`, confirm it's the same entry as `primary-600 Ghost Olive` in §2). Pull in any components the other two noted (rare). Keep the Distinctive Components subsection in full.

   **Distinctive Component tagging.** Every entry under "Distinctive Components" must start with an implementation-requirement tag on the first line, in this exact format:
   - `[CSS-only]` — achievable via CSS changes alone (colors, radii, shadows, fonts, transforms, pseudo-elements)
   - `[HTML-required]` — needs markup changes to implement (wrapped spans, new child elements, data-attributes the restyle agent would have to add)
   - `[JS-required]` — needs JavaScript (3D tilt, IntersectionObserver-driven effects, custom cursor, etc.)

   Tag placement: right after the component name heading, before the description. A restyle agent uses these tags to decide whether a component is reproducible at all in a CSS-only restyle pass.

5. **Section 5 — Layout Principles.** Primarily from `DESIGN-type.md`. Brief.

6. **Section 6 — Depth / Elevation.** Merge: color-specialist has the shadow values and tier catalogue; component-specialist has the interaction-state elevations and the inset-card signature. Combine into one coherent tier taxonomy with shadow recipes + usage notes.

   **Required subsection — `### Token Mapping`:** a downstream restyle uses a small fixed set of shadow CSS variables (`--shadow-sm`, `--shadow-md`, `--shadow-lg`, `--shadow-card`, `--shadow-glow`). Map your detected tiers onto them so an agent doesn't have to guess. Format:

   ```
   | CSS Variable | Maps To | Recipe |
   |---|---|---|
   | --shadow-sm | Tier 1 (Ambient) | <recipe or `none` if site has no sm tier> |
   | --shadow-md | Tier 2 (Elevated / hover) | <recipe> |
   | --shadow-lg | Tier 3 (Floating) | <recipe> |
   | --shadow-card | <which tier drives the default card elevation> | <recipe> |
   | --shadow-glow | Tier 4 (Neon / signature) or `none` | <recipe or `none`> |
   ```

   If the site uses exactly one shadow, map all three standard tokens to that recipe and mark the rest `none`. If the site uses zero shadows, every value is `none` — say so explicitly. If the site has custom tiers beyond these five (e.g. Inset, Floating Deep), declare them as extra custom tokens in the same table (`--shadow-inset`, `--shadow-float-deep`) with a note that a downstream agent needs to add them.

7. **Section 7 — Design Guardrails.** Synthesize rules from all three specialist perspectives. Aim for 10–18 guardrails covering: color (yellow-singular, tinted-borders-not-neutral, warm-body-surface, text-on-yellow-olive, utility-colors-stay-utility), type (weight-over-size, display-weight-pinned, weight-900-homepage-only, tracking-reserved), components (ghost-border-olive, cards-recessed-by-default, glow-one-per-viewport, skew-editorial, CTA-band-primary-dark), structural (radii-fixed, tailwind-reset-not-design).

   **Budget guardrails must include a priority order.** Any guardrail of the form "N of X per viewport/page" (neon glow, oversized display number, skew-headline highlight, hero CTA, etc.) is ambiguous without a tiebreak when the page has multiple candidates. For every budget rule, append a priority-ranked list of which candidate wins:

   ```
   Neon glow budget: 1 per viewport. Priority order:
     1. Featured/highlighted pricing tier
     2. Hero CTA or hero image
     3. Key stat / metric display
   If multiple candidates are simultaneously visible, the highest-priority one wins.
   ```

   Derive the ranking from where the effect actually appeared on the scraped pages (the three specialist reports should surface this). If unclear from the data, say so in the ranking note rather than inventing one.

   **Required subsection — `### Theme Strategy for Downstream Tools`:** a downstream restyle agent needs to know what to do with an existing `data-theme` toggle on the page. Derive the strategy from the Stage 4 dark probe result and write ONE of the following blocks verbatim:

   - **Dark-only (probe = light-only, but site is itself dark):**
     ```
     Theme strategy: dark-only.
     - Both the light and dark CSS variable sets must resolve to the dark palette from §2.
     - Preserve the data-theme toggle element (do not delete it), but make both states render identically.
     - Optionally: hide the toggle button via CSS (`[data-theme-toggle]{display:none}`) if the brand's own site has no theme toggle.
     ```
   - **Light-only (probe = light-only, site is itself light):**
     ```
     Theme strategy: light-only.
     - Both light and dark CSS variable sets must resolve to the light palette from §2.
     - Preserve the data-theme toggle element; make both states identical.
     - Optionally: hide the toggle via CSS if the brand has no theme toggle.
     ```
   - **Dual-mode (probe = dual):**
     ```
     Theme strategy: dual-mode.
     - Preserve the data-theme toggle and wire both states.
     - Light palette: [see §2 light tier / §9.5 deltas]
     - Dark palette:  [see §9.5 Dark Mode addendum]
     - Typography, spacing, and radii are mode-invariant.
     ```

   Pick exactly one of the three. The Stage 4 dark-probe result (`light-only` / `dual`) plus a glance at which tier dominates the site decides which. Do not hedge — a downstream agent needs a single directive.

8. **Section 8 — Responsive Behavior.** Primarily from `DESIGN-type.md`.

9. **Section 9 — Agent Prompt Guides.** Build from all three. The paste-ready snippet needs: palette (from color specialist), type hierarchy (from type specialist), component specs (from component specialist), and consolidated guardrails. Aim for a single fenced code block that an agent can drop into its system prompt verbatim.

   **Required — CSS variable contract block.** The paste-ready snippet MUST include a `/* CSS variable contract */` section naming every token a downstream restyle should define. At minimum:

   ```
   /* Surface & text */
   --color-bg-base, --color-bg-elev-1, --color-bg-elev-2, --color-surface-dim, --color-surface-muted
   --color-text-primary, --color-text-secondary, --color-text-tertiary, --color-text-on-accent
   --color-border-default, --color-border-alt, --color-border-semantic

   /* Accent & state */
   --color-accent, --color-accent-hover, --color-accent-ring
   --color-link, --color-focus-ring

   /* Inversion (CTA band, inverted hero, feature panel) — DEDICATED tokens, not overloads */
   --color-invert-bg       /* the inverted surface (e.g. yellow CTA band) */
   --color-invert-fg       /* body text on the inverted surface */
   --color-invert-btn-bg   /* button bg sitting on the inverted surface */
   --color-invert-btn-fg   /* button text on the inverted surface */

   /* Elevation (maps to Section 6 token mapping) */
   --shadow-sm, --shadow-md, --shadow-lg, --shadow-card, --shadow-glow
   ```

   Rule: never overload `--color-accent` or `--color-surface-invert` as a dual-purpose CTA-band token. If the site has a CTA band (e.g. yellow section with dark text and a dark button), emit the dedicated `--color-invert-*` quartet with brand-specific values. If the site has no inverted CTA band, still declare the quartet but set each to `var(--color-bg-base)` / `var(--color-text-primary)` etc., and add a comment `/* no inversion band in this brand — kept for contract parity */`.

   Include `--color-accent-ring` as a soft focus-ring color derived from the accent (typically the accent at 12–20% alpha).

Validate after writing:
```
node -e "import('${CLAUDE_PLUGIN_ROOT}/lib/design-md.mjs').then(m => { const md = require('fs').readFileSync('<OUTPUT_DIR>/DESIGN.md','utf8'); const v = m.validateDesignMd(md); console.log(JSON.stringify(v, null, 2)); process.exit(v.ok?0:1); })"
```
If invalid, fix and retry up to 2x. Never ship an invalid DESIGN.md.

Dark-mode addendum: if dual-mode, append `## 9.5 Dark Mode` with color/shadow deltas only (type/spacing/radii are mode-invariant).

## Stage 7 — Render previews

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/render-preview.mjs <output-dir>/DESIGN.md <output-dir>/preview.html
```
If dual-mode:
```
node ${CLAUDE_PLUGIN_ROOT}/scripts/render-preview.mjs <output-dir>/DESIGN.md <output-dir>/preview-dark.html --dark
```

## Stage 8 — Archive to registry

```
node ${CLAUDE_PLUGIN_ROOT}/scripts/registry-write.mjs \
  --output-dir <output-dir> \
  --url <url> \
  --mode ensemble \
  --run-id <RUN_ID> \
  --dark-mode <light-only|dual> \
  --pages <N> \
  --duration-ms <end-start> \
  --title "<brand or site title>"
```

Writes `<output-dir>/design-meta.json` and appends to `~/.design/registry.jsonl`.

## Stage 9 — Report

Tell the user, in one short message:
- `RUN_ID`
- Output paths (DESIGN.md, preview.html, preview-dark.html if dual)
- Number of pages scraped (light + dark counts)
- Dual-mode yes/no
- Total wall time
- "Archived to registry. Run `/design-browse` to see all past runs."

Do NOT paste the generated DESIGN.md content into chat — just the paths. Optionally list 3–5 headline findings from the ensemble diff (what the three specialists surfaced together that no single pass would have).

## Overwrite policy

Before writing DESIGN.md / preview.html / preview-dark.html, check existence. If any exists, ask the user to confirm overwrite.

## Failure handling

- Bootstrap fails → abort, surface error.
- Root URL unreachable → abort before stage 3.
- ≥ half of stage 3 pages failed → abort with per-page summary.
- Any specialist returns invalid markdown twice → abort the ensemble, surface validator errors.
- Opus synthesis produces invalid markdown twice → abort, surface validator errors.

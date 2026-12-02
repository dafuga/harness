# Harness Design Kit (`designs/_kit/`)

Read this one-page guide before generating or editing artboards. Do not search old runs for tokens or chrome.

## Files in this kit

- `tokens.css` — Light (`:root`) and dark (`:root[data-theme='dark']`) Harness design tokens. Inline into every artboard `<style>`.
- `chrome.html` — Minimal self-contained artboard shell (`1440x900` desktop / `390x844` mobile) with the required `<meta name="artboard-size">` tag.
- `montage.ts` — Builds contact-sheet HTML/PNG montages from `output/designs/<canvas>/` so you can inspect all artboards in 2–3 images.

## Workflow (keep cost low, keep quality high)

1. **Write each generator file once.** Avoid small inline patch scripts. Generate all artboards in one pass.
2. **Render everything.** Run `harness design render <canvas>` (renders light and dark PNGs to `output/designs/<canvas>/`).
3. **Review in 2–3 montages.** Run `bun designs/_kit/montage.ts <canvas>` and inspect the contact sheets. Never skip screenshot review.
4. **One fix pass.** Apply all visual fixes together, re-render, and spot-check the changed boards.
5. **Deliver in one command.** Write your flag question, options, and summary to a JSON file, then run:
   `harness design deliver <canvas> --item <tracker-id> --flag-file <path>`

## Model routing rubric (vvfexn)

| Tier (`design-tier:`) | Model & effort | Use when |
| --- | --- | --- |
| `variant` | Sonnet 5.5 (`medium`) | Styles and a sibling pattern already exist (extra states, phone/Mac sizes, sibling cards, copy/sample-data tweaks). |
| `page` | Opus 5.5 (`high`) | New page or flow built from existing design-system parts with a written spec. |
| `core` | Fable 5.2 (`high`) | New visual language, new Home/navigation concept, open product questions, "give Daniel options", or shared styles + first card family. |

## Fable core, cheaper variants

On multi-part tasks, Fable designs the shared styles, one reference artboard per family, and the spec. Hand off remaining states, phone/Mac sizes, and sibling cards to a child tracker item tagged `design-tier: variant` so it runs on Sonnet medium.

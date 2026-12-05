Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 textbox "Write your answer…", placeholder "Write your answer…"

Style, read from the approved design by script and judged by the shared tester:
- this part (e198): 471x280px, background rgb(250,252,254), border 1px solid rgb(226,194,98), radius 10px, padding 12px 14px 12px 14px, placeholder rgb(86,96,106), ring 3px rgb(233,227,214), no outline
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour. A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-primary-line-strong) = #e2c262
- placeholder: var(--hx-color-text-muted) = #56606a (board #6f7683)
- ring: color-mix(in srgb, var(--hx-gold) 16%, transparent)

The design draws textbox "Write your answer…" (e198) with the focus in it: what it shows only while focused (a ring, another border) belongs under :focus, and the tester focuses the field before it reads and pictures it. The browser's own focus outline is read and pictured too: write `outline: none` on the focused field unless the style above names an outline.

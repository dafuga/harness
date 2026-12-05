Contract rows, fixed by the build before you started (design element, kind, example value):
- e211 text "Nudge real-call tests on staging"
- e212 text "Nudge · Grok Bot · In progress"
- e213 text "in 25m"

Look, read from the approved design by script and judged by the shared tester:
- text "in 25m" (e213): background var(--hx-color-primary-soft)
- 13px text: "Nudge real-call tests on staging"
- 11px text: "Nudge · Grok Bot · In progress", "in 25m"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e209): 636x52px, background rgb(250,252,254), border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px
- text "in 25m" (e213): 60x19px, background rgb(252,242,212), radius pill, padding 3px 9px 3px 9px, text rgb(107,74,0) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "Nudge · Grok Bot · In progress" (e212): text rgb(86,96,106) 11px, font-weight 400, letter-spacing normal, line-height normal
- text "Nudge real-call tests on staging" (e211): text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)

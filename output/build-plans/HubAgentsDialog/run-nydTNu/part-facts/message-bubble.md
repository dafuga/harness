Contract rows, fixed by the build before you started (design element, kind, example value):
- e256 text "Grok Bot finished the staging call tests: 6 of 6 passed. Approve the Nudge production window for Sat 09:00? Rollback is the previous deploy."
- e257 text "22:26"

Look, read from the approved design by script and judged by the shared tester:
- text "Grok Bot finished the staging call tests: 6 o..." (e256): background var(--hx-color-primary-soft)
- 14px text: "Grok Bot finished the staging..."
- 11px text: "22:26"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Grok Bot finished the staging call tests: 6 o..." (e256): 511x66px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 12px, padding 11px 14px 11px 14px, text rgb(13,26,38) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "22:26" (e257): text rgb(86,96,106) 11px, font-weight 400, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

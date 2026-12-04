Contract rows, fixed by the build before you started (design element, kind, example value):
- e252 text "Approve without Android"
- e253 text "iOS ships first; Android becomes a later task"

Look, read from the approved design by script and judged by the shared tester:
- one box (e251) around the 2 rows from text "Approve without Android" (e252) to text "iOS ships first; Android becomes a later task" (e253)
- 14px text: "Approve without Android"
- 12px text: "iOS ships first; Android beco..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e251): 424x67px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px
- text "Approve without Android" (e252): text rgb(26,35,48) 14px, font-weight 700, letter-spacing normal, line-height 20.3px (1.45)
- text "iOS ships first; Android becomes a later task" (e253): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 17.4px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

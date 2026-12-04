Contract rows, fixed by the build before you started (design element, kind, example value):
- e203 text "All 5"
- e203 button "All"
- e204 text "5"

Look, read from the approved design by script and judged by the shared tester:
- one box (e203) around the 2 rows from text "All 5" (e203) to text "5" (e204)
- 13px text: "All 5", "5"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e203): 57x30px, background rgb(228,232,237), border 1px solid rgb(90,102,116), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "5" (e204): text rgb(86,96,106) 13px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- border #5a6674: no theme token has this value
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

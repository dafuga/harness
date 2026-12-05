Contract rows, fixed by the build before you started (design element, kind, example value):
- e69 text "live"

Look, read from the approved design by script and judged by the shared tester:
- text "live" (e69): background var(--hx-color-success-soft)
- e70, about 6x7px: painted green (hue 158)
- 12px text: "live"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e69): 54x25px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-success-soft) = #daf7ed
- border: var(--hx-color-success-line) = #a7ccc1
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-chip-run-text) = #0c6645

Contract rows, fixed by the build before you started (design element, kind, example value):
- e209 text "Confirm answer"
- e209 button "Confirm answer"

Look, read from the approved design by script and judged by the shared tester:
- text "Confirm answer" (e209): background var(--hx-color-primary-tint)
- button "Confirm answer" (e209): background var(--hx-color-primary-tint), filled yellow (hue 46)
- 13px text: "Confirm answer"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e209): 134x34px, background rgb(251,235,188), border 1px solid rgb(226,194,98), radius 7px, padding 8px 16px 8px 16px, text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height 15.6px (1.2)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-primary-ink) = #6b4a00

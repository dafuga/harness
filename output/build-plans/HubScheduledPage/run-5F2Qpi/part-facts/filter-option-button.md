Contract rows, fixed by the build before you started (design element, kind, example value):
- e100 text "All"
- e101 text "6"

Look, read from the approved design by script and judged by the shared tester:
- e99, about 67x33px: painted yellow (hue 46)
- one box (e99) around the 2 rows from text "All" (e100) to text "6" (e101)
- 13px text: "All", "6"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e99): 66x32px, background rgb(251,235,188), border 1px solid rgb(226,194,98), radius pill, padding 0px 14px 0px 14px
- text "6" (e101): text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "All" (e100): text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-primary-ink) = #6b4a00

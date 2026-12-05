Contract rows, fixed by the build before you started (design element, kind, example value):
- e109 text "One structure agents can follow"
- e110 text "Generators, specs and audit limits keep files small and predictable, so an agent reads the project the way you do."

Look, read from the approved design by script and judged by the shared tester:
- one box (e108) around the 2 rows from text "One structure agents can follow" (e109) to text "Generators, specs and audit limits keep files..." (e110)
- 17px text: "One structure agents can follow"
- 14px text: "Generators, specs and audit l..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e108): 562x123px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 22px 22px 22px 22px
- text "One structure agents can follow" (e109): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height 22.1px (1.3)
- text "Generators, specs and audit limits keep files..." (e110): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 22.4px (1.6)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f

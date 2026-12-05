Contract rows, fixed by the build before you started (design element, kind, example value):
- e252 text "When"
- e255 text "Date"
- e258 text "Time (optional)"

Look, read from the approved design by script and judged by the shared tester:
- 12px text: "When", "Date", "Time (optional)"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Date" (e255): text rgb(86,96,106) 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
- text "Time (optional)" (e258): text rgb(86,96,106) 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
- text "When" (e252): text rgb(86,96,106) 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #505c69)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x660: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Date" (p5) at 20,291, 32x17px: 14px, font-weight 600, letter-spacing normal, line-height 20px (1.43)
- text "Time (optional)" (p6) at 20,389, 103x17px: 14px, font-weight 600, letter-spacing normal, line-height 20px (1.43)
- textbox "Date" (p13) at 21,317, 348x46px
- textbox "Time (optional)" (p14) at 21,415, 348x46px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "When" (e252)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

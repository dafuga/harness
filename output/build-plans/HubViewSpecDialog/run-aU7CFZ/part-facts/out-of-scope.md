Contract rows, fixed by the build before you started (design element, kind, example value):
- e240 text "Out of scope"
- e242 text "Email and SMS"
- e243 text "Quiet hours"

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Out of scope"
- 13px text: "Email and SMS", "Quiet hours"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Email and SMS" (e242): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Quiet hours" (e243): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Out of scope" (e240): text rgb(26,35,48) 14px, font-weight 700, letter-spacing normal, line-height 20.3px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Out of scope" (p25) at 16,650, 99x18px: 16px, font-weight 700, letter-spacing normal, line-height 23.2px (1.45)
- text "Email and SMS" (p26) at 36,678, 96x17px: 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
- text "Quiet hours" (p27) at 36,706, 75x17px: 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

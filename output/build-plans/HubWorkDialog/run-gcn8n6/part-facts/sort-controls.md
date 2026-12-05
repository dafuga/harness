Contract rows, fixed by the build before you started (design element, kind, example value):
- e200 text "Soonest first"
- e200 button "Soonest first"
- e201 text "By project"
- e201 button "By project"

Look, read from the approved design by script and judged by the shared tester:
- 12px text: "Soonest first", "By project"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e199): 198x32px, background rgb(227,230,235), radius 9px, padding 3px 3px 3px 3px
- text "Soonest first" (e200): 101x26px, background rgb(250,252,254), radius 7px, padding 6px 14px 6px 14px, text rgb(26,35,48) 12px, font-weight 600, letter-spacing normal, line-height normal
- text "By project" (e201): text rgb(68,77,88) 12px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- background: var(--hx-color-surface-card) = #fafcfe
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-paused) = #444d58

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1060: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Soonest first" (p3) at 56,110, 101x16px: 14px, font-weight 600, letter-spacing normal, line-height normal
- text "By project" (p4) at 244,110, 81x16px: 14px, font-weight 600, letter-spacing normal, line-height normal
- button "Soonest first" (p3) at 20,96, 173x44px
- button "By project" (p4) at 199,96, 171x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

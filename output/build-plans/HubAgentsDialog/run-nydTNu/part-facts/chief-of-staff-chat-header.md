Contract rows, fixed by the build before you started (design element, kind, example value):
- e248 text "Chief of Staff"
- e249 text "primary Mac · Opus 5.5"
- e250 text "Needs you"

Look, read from the approved design by script and judged by the shared tester:
- 16px text: "Chief of Staff"
- 12px text: "primary Mac · Opus 5.5"
- 11px text: "Needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e246): 758x74px, background rgb(250,252,254), border-bottom 1px solid rgb(207,214,224), square corners, padding 16px 24px 16px 24px
- text "Needs you" (e250): 76x21px, background rgb(243,221,225), radius pill, padding 3px 9px 3px 9px, text rgb(42,26,32) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "primary Mac · Opus 5.5" (e249): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Chief of Staff" (e248): text rgb(13,26,38) 16px, font-weight 650, letter-spacing normal, line-height 20.8px (1.3)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-need) = #f3dde1
- text: var(--hx-color-chip-need-text) = #2a1a20

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "primary Mac · Opus 5.5" (p32) at 16,868, 141x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e247 text "Area"
- e249 text "Work"
- e249 button "Work"
- e250 text "Personal"
- e250 button "Personal"

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Work", "Personal"
- 12px text: "Area"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Work" (e249): 207x40px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius 8px, padding 0px 12px 0px 12px, text rgb(51,65,79) 14px, font-weight 500, letter-spacing normal, line-height normal
- text "Personal" (e250): 207x40px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius 8px, padding 0px 12px 0px 12px, text rgb(51,65,79) 14px, font-weight 500, letter-spacing normal, line-height normal
- text "Area" (e247): text rgb(86,96,106) 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #505c69)
- background: var(--hx-color-option) = #f6f5ef
- border: var(--hx-color-option-line) = #c9c4ac
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x660: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Work" (p3) at 37,175, 40x18px: 16px, font-weight 600, letter-spacing normal, line-height 22px (1.38)
- text "Personal" (p4) at 37,235, 66x18px: 16px, font-weight 600, letter-spacing normal, line-height 22px (1.38)
- button "Work" (p3) at 20,158, 350x52px
- button "Personal" (p4) at 20,218, 350x52px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Area" (e247)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

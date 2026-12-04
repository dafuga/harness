Contract rows, fixed by the build before you started (design element, kind, example value):
- e208 text "Cancel"
- e208 button "Cancel"
- e209 text "Confirm answer"
- e209 button "Confirm answer"

Look, read from the approved design by script and judged by the shared tester:
- text "Confirm answer" (e209): background var(--hx-color-primary-tint)
- button "Confirm answer" (e209): background var(--hx-color-primary-tint), filled yellow (hue 46)
- 13px text: "Cancel", "Confirm answer"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e207): 478x63px, background rgb(242,245,250), border-top 1px solid rgb(207,214,224), radius 10px, padding 14px 24px 14px 24px
- text "Cancel" (e208): 77x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 7px, padding 8px 16px 8px 16px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 15.6px (1.2)
- text "Confirm answer" (e209): 134x34px, background rgb(251,235,188), border 1px solid rgb(226,194,98), radius 7px, padding 8px 16px 8px 16px, text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height 15.6px (1.2)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- background: var(--hx-color-surface-card) = #fafcfe
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-primary-ink) = #6b4a00

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Confirm answer" (p1) at 48,41, 149x23px: 20px, font-weight 700, letter-spacing normal, line-height 26px (1.3)
- text "Cancel" (p5) at 169,543, 52x18px: 16px, font-weight 600, letter-spacing normal, line-height normal
- button "Confirm answer" (p6) at 16,470, 358x48px
- button "Cancel" (p5) at 16,528, 358x48px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

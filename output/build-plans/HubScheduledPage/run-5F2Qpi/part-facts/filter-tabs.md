Contract rows, fixed by the build before you started (design element, kind, example value):
- e100 text "All"
- e101 text "6"
- e103 text "Routines"
- e104 text "5"
- e106 text "One-off"
- e107 text "1"
- e109 text "Paused"
- e110 text "1"

Look, read from the approved design by script and judged by the shared tester:
- e99, about 67x33px: painted yellow (hue 46)
- one box (e99) around the 2 rows from text "All" (e100) to text "6" (e101): 66x32px, background rgb(251,235,188), border 1px solid rgb(226,194,98), radius pill, padding 0px 14px 0px 14px
- one box (e102) around the 2 rows from text "Routines" (e103) to text "5" (e104): 103x32px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius pill, padding 0px 14px 0px 14px
- one box (e105) around the 2 rows from text "One-off" (e106) to text "1" (e107): 95x32px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius pill, padding 0px 14px 0px 14px
- one box (e108) around the 2 rows from text "Paused" (e109) to text "1" (e110): 94x32px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius pill, padding 0px 14px 0px 14px
- 13px text: "All", "6", "Routines", "5", "One-off", "1" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone.

Style, read from the approved design by script and judged by the shared tester:
- this part (e98): 878x66px, background rgb(242,245,250), border-top 1px solid rgb(207,214,224), border-bottom 1px solid rgb(207,214,224), square corners, padding 16px 24px 16px 24px
- text "5" (e104): text rgb(86,96,106) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "1" (e107): text rgb(86,96,106) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "1" (e110): text rgb(86,96,106) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "6" (e101): text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "All" (e100): text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Paused" (e109): text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "One-off" (e106): text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "Routines" (e103): text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- border: var(--hx-color-primary-line-strong) = #e2c262
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All" (p4) at 71,158, 25x16px: 14px, font-weight 600, letter-spacing normal, line-height 22px (1.57)
- text "6" (p5) at 115,160, 8x14px: 12px, font-weight 700, letter-spacing normal, line-height 20px (1.67)
- text "Routines" (p6) at 229,158, 75x16px: 14px, font-weight 600, letter-spacing normal, line-height 22px (1.57)
- text "5" (p7) at 323,160, 8x14px: 12px, font-weight 700, letter-spacing normal, line-height 20px (1.67)
- text "1" (p9) at 134,212, 8x14px: 12px, font-weight 700, letter-spacing normal, line-height 20px (1.67)
- option "All 6" (p44) at 16,144, 175x44px
- option "Routines 5" (p45) at 199,144, 175x44px
- option "One-off 1" (p46) at 16,196, 175x44px
- option "Paused 1" (p47) at 199,196, 175x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

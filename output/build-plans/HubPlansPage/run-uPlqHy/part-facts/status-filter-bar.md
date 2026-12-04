Contract rows, fixed by the build before you started (design element, kind, example value):
- e203 text "All 5"
- e203 button "All"
- e204 text "5"
- e205 text "Draft 1"
- e205 button "Draft"
- e206 text "1"
- e207 text "In review 1"
- e207 button "In review"
- e208 text "1"
- e209 text "Approved 1"
- e209 button "Approved"
- e210 text "1"
- e211 text "In progress 1"
- e211 button "In progress"
- e212 text "1"
- e213 text "Done 1"
- e213 button "Done"
- e214 text "1"

Look, read from the approved design by script and judged by the shared tester:
- one box (e203) around the 2 rows from text "All 5" (e203) to text "5" (e204)
- one box (e205) around the 2 rows from text "Draft 1" (e205) to text "1" (e206)
- one box (e207) around the 2 rows from text "In review 1" (e207) to text "1" (e208)
- one box (e209) around the 2 rows from text "Approved 1" (e209) to text "1" (e210)
- one box (e211) around the 2 rows from text "In progress 1" (e211) to text "1" (e212)
- one box (e213) around the 2 rows from text "Done 1" (e213) to text "1" (e214)
- 13px text: "All 5", "5", "Draft 1", "1", "In review 1", "Approved 1" and 6 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e202): 878x55px, background rgb(242,245,250), border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 24px 12px 24px
- text "All 5" (e203): 57x30px, background rgb(228,232,237), border 1px solid rgb(90,102,116), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Draft 1" (e205): 71x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Done 1" (e213): 72x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "In review 1" (e207): 94x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Approved 1" (e209): 99x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "In progress 1" (e211): 108x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "5" (e204): text rgb(86,96,106) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "1" (e206): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "1" (e208): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- border #5a6674: no theme token has this value
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All 5" (p4) at 31,98, 30x17px: 14px, font-weight 600, letter-spacing normal, line-height 18.9px (1.35)
- text "Draft 1" (p5) at 99,98, 45x17px: 14px, font-weight 600, letter-spacing normal, line-height 18.9px (1.35)
- text "In review 1" (p6) at 182,98, 71x17px: 14px, font-weight 600, letter-spacing normal, line-height 18.9px (1.35)
- text "Approved 1" (p7) at 31,150, 76x17px: 14px, font-weight 600, letter-spacing normal, line-height 18.9px (1.35)
- text "In progress 1" (p8) at 145,150, 86x17px: 14px, font-weight 600, letter-spacing normal, line-height 18.9px (1.35)
- text "Done 1" (p9) at 269,150, 46x17px: 14px, font-weight 600, letter-spacing normal, line-height 18.9px (1.35)
- button "All 5" (p4) at 16,86, 60x44px
- button "Draft 1" (p5) at 84,86, 75x44px
- button "In review 1" (p6) at 167,86, 101x44px
- button "Approved 1" (p7) at 16,138, 106x44px
- button "In progress 1" (p8) at 130,138, 116x44px
- button "Done 1" (p9) at 254,138, 76x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

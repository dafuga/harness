Contract rows, fixed by the build before you started (design element, kind, example value):
- e202 text "All 5"
- e202 button "All"
- e203 text "5"
- e204 text "Draft 1"
- e204 button "Draft"
- e205 text "1"
- e206 text "In review 1"
- e206 button "In review"
- e207 text "1"
- e208 text "Approved 1"
- e208 button "Approved"
- e209 text "1"
- e210 text "In progress 1"
- e210 button "In progress"
- e211 text "1"
- e212 text "Done 1"
- e212 button "Done"
- e213 text "1"

Look, read from the approved design by script and judged by the shared tester:
- one box (e202) around the 2 rows from text "All 5" (e202) to text "5" (e203)
- one box (e204) around the 2 rows from text "Draft 1" (e204) to text "1" (e205)
- one box (e206) around the 2 rows from text "In review 1" (e206) to text "1" (e207)
- one box (e208) around the 2 rows from text "Approved 1" (e208) to text "1" (e209)
- one box (e210) around the 2 rows from text "In progress 1" (e210) to text "1" (e211)
- one box (e212) around the 2 rows from text "Done 1" (e212) to text "1" (e213)
- 13px text: "All 5", "5", "Draft 1", "1", "In review 1", "Approved 1" and 6 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "All 5" (e202): 63x30px, background rgb(13,26,38), border 1px solid rgb(13,26,38), radius pill, padding 0px 12px 0px 12px, text rgb(242,245,250) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Draft 1" (e204): 75x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "Done 1" (e212): 77x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "In review 1" (e206): 102x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "Approved 1" (e208): 105x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "In progress 1" (e210): 115x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "1" (e205): text rgb(86,96,106) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "1" (e207): text rgb(86,96,106) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "1" (e211): text rgb(86,96,106) 13px, font-weight 500, letter-spacing normal, line-height normal
- text "1" (e213): text rgb(86,96,106) 13px, font-weight 500, letter-spacing normal, line-height normal
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-text) = #0d1a26
- border: var(--hx-color-text) = #0d1a26
- text: var(--panel) = #f2f5fa
- background: var(--hx-color-option) = #f6f5ef
- border: var(--hx-color-option-line) = #c9c4ac
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text-muted) = #56606a (board #505c69)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All 5" (p4) at 31,138, 33x15px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Draft 1" (p5) at 102,138, 51x15px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "In review 1" (p6) at 191,138, 81x15px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Approved 1" (p7) at 31,190, 84x15px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "In progress 1" (p8) at 153,190, 97x15px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Done 1" (p9) at 288,190, 51x15px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- button "All 5" (p4) at 16,124, 63x44px
- button "Draft 1" (p5) at 87,124, 81x44px
- button "In review 1" (p6) at 176,124, 111x44px
- button "Approved 1" (p7) at 16,176, 114x44px
- button "In progress 1" (p8) at 138,176, 127x44px
- button "Done 1" (p9) at 273,176, 81x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

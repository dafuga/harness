Contract rows, fixed by the build before you started (design element, kind, example value):
- e202 text "All"
- e202 button "All"
- e203 text "5"
- e204 text "Draft"
- e204 button "Draft"
- e205 text "1"
- e206 text "In review"
- e206 button "In review"
- e207 text "1"
- e208 text "Approved"
- e208 button "Approved"
- e209 text "1"
- e210 text "In progress"
- e210 button "In progress"
- e211 text "1"
- e212 text "Done"
- e212 button "Done"
- e213 text "1"

Look, read from the approved design by script and judged by the shared tester:
- one box (e202) around the 2 rows from text "All" (e202) to text "5" (e203)
- one box (e204) around the 2 rows from text "Draft" (e204) to text "1" (e205)
- one box (e206) around the 2 rows from text "In review" (e206) to text "1" (e207)
- one box (e208) around the 2 rows from text "Approved" (e208) to text "1" (e209)
- one box (e210) around the 2 rows from text "In progress" (e210) to text "1" (e211)
- one box (e212) around the 2 rows from text "Done" (e212) to text "1" (e213)
- 13px text: "All", "5", "Draft", "1", "In review", "Approved" and 6 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "All" (e202): 63x30px, background rgb(13,26,38), border 1px solid rgb(13,26,38), radius pill, padding 0px 12px 0px 12px, text rgb(242,245,250) 13px bold
- text "Draft" (e204): 75x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "Done" (e212): 77x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "In review" (e206): 102x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "Approved" (e208): 105x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "In progress" (e210): 115x30px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "1" (e205): text rgb(86,96,106) 13px regular
- text "1" (e207): text rgb(86,96,106) 13px regular
- text "1" (e211): text rgb(86,96,106) 13px regular
- text "1" (e213): text rgb(86,96,106) 13px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-text) = #0d1a26
- border: var(--hx-color-text) = #0d1a26
- text: var(--panel) = #f2f5fa
- background: var(--hx-color-option) = #f6f5ef
- border: var(--hx-color-option-line) = #c9c4ac
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text-muted) = #56606a (board #505c69)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All 5" (p4) at 31,138, 33x15px
- text "Draft 1" (p5) at 102,138, 51x15px
- text "In review 1" (p6) at 191,138, 81x15px
- text "Approved 1" (p7) at 31,190, 84x15px
- text "In progress 1" (p8) at 153,190, 97x15px
- text "Done 1" (p9) at 288,190, 51x15px
- button "All 5" (p4) at 16,124, 63x44px
- button "Draft 1" (p5) at 87,124, 81x44px
- button "In review 1" (p6) at 176,124, 111x44px
- button "Approved 1" (p7) at 16,176, 114x44px
- button "In progress 1" (p8) at 138,176, 127x44px
- button "Done 1" (p9) at 273,176, 81x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

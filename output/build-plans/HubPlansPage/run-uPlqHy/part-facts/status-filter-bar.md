Contract rows, fixed by the build before you started (design element, kind, example value):
- e203 text "All"
- e203 button "All"
- e204 text "5"
- e205 text "Draft"
- e205 button "Draft"
- e206 text "1"
- e207 text "In review"
- e207 button "In review"
- e208 text "1"
- e209 text "Approved"
- e209 button "Approved"
- e210 text "1"
- e211 text "In progress"
- e211 button "In progress"
- e212 text "1"
- e213 text "Done"
- e213 button "Done"
- e214 text "1"

Look, read from the approved design by script and judged by the shared tester:
- one box (e203) around the 2 rows from text "All" (e203) to text "5" (e204)
- one box (e205) around the 2 rows from text "Draft" (e205) to text "1" (e206)
- one box (e207) around the 2 rows from text "In review" (e207) to text "1" (e208)
- one box (e209) around the 2 rows from text "Approved" (e209) to text "1" (e210)
- one box (e211) around the 2 rows from text "In progress" (e211) to text "1" (e212)
- one box (e213) around the 2 rows from text "Done" (e213) to text "1" (e214)
- 13px text: "All", "5", "Draft", "1", "In review", "Approved" and 6 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e202): 878x55px, background rgb(242,245,250), border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 24px 12px 24px
- text "All" (e203): 60x30px, background rgb(228,232,237), border 1px solid rgb(90,102,116), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Draft" (e205): 73x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "Done" (e213): 74x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "In review" (e207): 99x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "Approved" (e209): 103x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "In progress" (e211): 113x30px, border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(51,65,79) 13px regular
- text "1" (e208): text rgb(86,96,106) 13px regular
- text "1" (e212): text rgb(86,96,106) 13px regular
- text "1" (e214): text rgb(86,96,106) 13px regular
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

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
- text "All 5" (p4) at 31,99, 35x16px
- text "Draft 1" (p5) at 104,99, 55x16px
- text "In review 1" (p6) at 197,99, 88x16px
- text "Approved 1" (p7) at 31,151, 91x16px
- text "In progress 1" (p8) at 160,151, 104x16px
- text "Done 1" (p9) at 302,151, 55x16px
- button "All 5" (p4) at 16,86, 65x44px
- button "Draft 1" (p5) at 89,86, 85x44px
- button "In review 1" (p6) at 182,86, 118x44px
- button "Approved 1" (p7) at 16,138, 121x44px
- button "In progress 1" (p8) at 145,138, 134x44px
- button "Done 1" (p9) at 287,138, 85x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e59 text "All"
- e59 tab "All"
- e60 text "Active"
- e60 tab "Active"

Look, read from the approved design by script and judged by the shared tester:
- one box (e58) around the 2 rows from text "All" (e59) to tab "Active" (e60)
- 13px text: "All", "Active"
- tab "All" (e59): its box is drawn 47x30px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e58): 125x38px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 3px 3px 3px 3px
- text "All" (e59): 47x30px, background rgb(228,232,237), radius 7px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "Active" (e60): text rgb(51,65,79) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All" (p3) at 96,98, 22x18px
- tablist "All Active" (p26) at 16,80, 358x54px
- tab "All" (p3) at 21,85, 172x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

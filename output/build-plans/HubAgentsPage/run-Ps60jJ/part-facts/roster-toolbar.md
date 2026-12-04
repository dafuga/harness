Contract rows, fixed by the build before you started (design element, kind, example value):
- e67 text "6 · 1 needs you · 3 working"
- e68 text "Add agent"
- e68 button "Add agent"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "Add agent"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Look not read by script: look was not read by script for e67 (e67 is at 252,101 162x18 in the plan and at 252,101 164x18 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- text "Add agent" (e68): 99x42px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- text: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "6 · 1 needs you · 3 working" (p6) at 16,86, 164x16px
- text "Add agent" (p7) at 287,85, 76x19px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

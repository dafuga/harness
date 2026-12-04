Contract rows, fixed by the build before you started (design element, kind, example value):
- e65 text "Blocked - needs you"
- e66 text "3 need you"

Look not read by script: look was not read by script for e65, e66 (e65 is at 289,177 157x24 in the plan and at 289,177 159x24 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- this part (e64): 1134x54px, background rgb(242,245,250), border-bottom 1px solid rgb(210,214,220), square corners, padding 14px 20px 14px 20px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Blocked - needs you" (p10) at 16,215, 159x20px
- text "3 need you" (p11) at 300,217, 64x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

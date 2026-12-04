Contract rows, fixed by the build before you started (design element, kind, example value):
- e71 text "Field Notes"
- e72 text "waiting 3h"
- e76 text "Should exports keep archived projects?"
- e78 text "Keep archived"
- e78 button "Keep archived"
- e79 text "Drop archived"
- e79 button "Drop archived"
- e85 text "Blocked"
- e86 text "Add offline cache to the survey form"
- e88 text "Field Notes"
- e89 text "FN-214"
- e90 text "Shaping"
- e96 text "Ledger App"
- e97 text "waiting 1d"
- e101 text "Which currency rounds the monthly total?"
- e103 text "Round to whole units"
- e103 button "Round to whole units"
- e104 text "Keep two decimals"
- e104 button "Keep two decimals"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "waiting 3h waiting 3h" (e73) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.8"/><path d="M8 5v3.2l2 1.3"/></svg>
- icon beside "Field Notes waiting 3h waiting 3h Should expo..." (e80) and 2 more like it: <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
- 15px text: "Add offline cache to the surv..."
- 14px text: "Should exports keep archived ...", "Which currency rounds the mon..."
- 13px text: "Keep archived", "Drop archived", "Round to whole units", "Keep two decimals"
- 12px text: "waiting 3h", "Field Notes", "Shaping", "waiting 1d"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Look not read by script: look was not read by script for e71, e85, e89, e96 (e71 is at 289,233 81x22 in the plan and at 289,233 82x22 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- text "Keep archived" (e78): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Drop archived" (e79): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Round to whole units" (e103): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Keep two decimals" (e104): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Shaping" (e90): text rgb(86,96,106) 12px regular
- text "Field Notes" (e88): text rgb(86,96,106) 12px regular
- text "waiting 3h" (e72): text rgb(86,96,106) 12px regular
- text "waiting 1d" (e97): text rgb(86,96,106) 12px regular
- text "Should exports keep archived projects?" (e76): text rgb(59,70,80) 14px regular
- text "Which currency rounds the monthly total?" (e101): text rgb(59,70,80) 14px regular
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Field Notes" (p12) at 31,267, 87x20px
- text "Keep archived" (p13) at 46,341, 103x19px
- text "Drop archived" (p14) at 46,393, 101x19px
- text "Blocked" (p15) at 40,468, 47x15px
- text "Add offline cache to the survey form" (p16) at 31,494, 281x20px
- text "FN-214" (p18) at 115,522, 45x16px
- text "Shaping" (p19) at 175,522, 50x16px
- text "Ledger App" (p20) at 31,580, 90x20px
- text "Round to whole units" (p21) at 46,654, 150x19px
- text "Keep two decimals" (p22) at 46,706, 135x19px
- button "Field Notes" (p12) at 31,266, 107x22px
- button "Keep archived" (p13) at 31,329, 328x44px
- button "Drop archived" (p14) at 31,381, 328x44px
- button "Ledger App" (p20) at 31,579, 110x22px
- button "Round to whole units" (p21) at 31,642, 328x44px
- button "Keep two decimals" (p22) at 31,694, 328x44px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "waiting 3h" (e72)
- text "Should exports keep archived projects?" (e76)
- text "waiting 1d" (e97)
- text "Which currency rounds the monthly total?" (e101)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

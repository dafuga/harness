Contract rows, fixed by the build before you started (design element, kind, example value):
- e337 text "Agents"
- e337 button "Agents, 3 have questions"
- e339 text "HC"
- e340 text "NC"
- e341 text "ST"
- e342 text "3 have questions"

Look, read from the approved design by script and judged by the shared tester:
- text "3 have questions" (e342): background var(--hx-color-primary-soft)
- one box (e337) around the 5 rows from text "Agents" (e337) to text "3 have questions" (e342)
- 14px text: "Agents"
- 12px text: "3 have questions"
- 10px text: "HC", "NC", "ST"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e337): 347x48px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius pill, padding 0px 16px 0px 10px, text rgb(13,26,38) 14px bold
- text "HC" (e339): 28x28px, background rgb(228,232,237), border 2px solid rgb(110,97,47), radius pill, text rgb(13,26,38) 10px bold
- text "NC" (e340): 28x28px, background rgb(228,232,237), border 2px solid rgb(110,97,47), radius pill, text rgb(13,26,38) 10px bold
- text "ST" (e341): 28x28px, background rgb(228,232,237), border 2px solid rgb(110,97,47), radius pill, text rgb(13,26,38) 10px bold
- text "3 have questions" (e342): 148x22px, background rgb(252,242,212), border 1px solid rgb(110,97,47), radius pill, padding 0px 8px 0px 8px, text rgb(110,97,47) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed
- border: var(--hx-color-accent) = #6e612f
- background: var(--hx-color-primary-soft) = #fcf2d4
- text: var(--hx-color-accent) = #6e612f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "HC" (p39) at 33,737, 16x11px
- text "NC" (p40) at 65,737, 16x11px
- text "ST" (p41) at 98,737, 14x11px
- text "Agents" (p42) at 129,734, 55x16px
- text "3 have questions" (p43) at 219,735, 116x14px
- button "Agents, 3 have questions" (p54) at 16,718, 358x48px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

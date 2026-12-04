Contract rows, fixed by the build before you started (design element, kind, example value):
- e71 text "To do"
- e73 text "7"
- e74 text "In progress"
- e76 text "5"
- e77 text "Blocked"
- e79 text "5"
- e81 text "3 need you"
- e83 text "Done"
- e85 text "14 this week"

Look, read from the approved design by script and judged by the shared tester:
- text "3 need you" (e81): background var(--hx-color-primary-soft)
- e75, about 8x8px: painted blue (hue 211)
- e78, about 8x8px: painted red (hue 355)
- 13px text: "To do", "7", "In progress", "5", "Blocked", "Done" and 2 more
- 12px text: "3 need you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "3 need you" (e81): 107x22px, background rgb(252,242,212), border 1px solid rgb(110,97,47), radius pill, padding 0px 8px 0px 8px, text rgb(110,97,47) 12px bold
- text "5" (e76): text rgb(86,96,106) 13px regular
- text "5" (e79): text rgb(86,96,106) 13px regular
- text "7" (e73): text rgb(86,96,106) 13px regular
- text "14 this week" (e85): text rgb(86,96,106) 13px regular
- text "To do" (e71): text rgb(13,26,38) 13px bold
- text "In progress" (e74): text rgb(13,26,38) 13px bold
- text "Blocked" (e77): text rgb(13,26,38) 13px bold
- text "Done" (e83): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-accent) = #6e612f
- text: var(--hx-color-accent) = #6e612f
- background: var(--hx-color-badge-slate) = #5d6f8c (board #4875a4)
- background: var(--hx-color-error) = #ad434b

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Need you" (p4) at 119,48, 52x13px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "To do" (e71)
- text "In progress" (e74)
- text "Blocked" (e77)
- text "3 need you" (e81)
- text "Done" (e83)
- text "14 this week" (e85)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

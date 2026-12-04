Contract rows, fixed by the build before you started (design element, kind, example value):
- e61 text "All projects"
- e61 button "All projects"
- e62 text "17"
- e63 text "Harness"
- e63 button "Harness"
- e64 text "8"
- e65 text "Notes app"
- e65 button "Notes app"
- e66 text "5"
- e67 text "Shop site"
- e67 button "Shop site"
- e68 text "4"

Look, read from the approved design by script and judged by the shared tester:
- text "All projects" (e61): background var(--hx-color-primary-soft)
- button "All projects" (e61): background var(--hx-color-primary-soft)
- one box (e61) around the 2 rows from text "All projects" (e61) to text "17" (e62)
- one box (e63) around the 2 rows from text "Harness" (e63) to text "8" (e64)
- one box (e65) around the 2 rows from text "Notes app" (e65) to text "5" (e66)
- one box (e67) around the 2 rows from text "Shop site" (e67) to text "4" (e68)
- 13px text: "All projects", "17", "Harness", "8", "Notes app", "5" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Harness" (e63): 95x32px, border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px regular
- text "Shop site" (e67): 103x32px, border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px regular
- text "Notes app" (e65): 108x32px, border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px regular
- text "All projects" (e61): 134x32px, background rgb(252,242,212), border 1px solid rgb(243,195,59), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "8" (e64): text rgb(86,96,106) 13px regular
- text "5" (e66): text rgb(86,96,106) 13px regular
- text "4" (e68): text rgb(86,96,106) 13px regular
- text "17" (e62): text rgb(86,96,106) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- border: var(--hx-color-border-strong) = #b2b8bf

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All projects" (p15) at 29,152, 83x15px
- text "17" (p16) at 120,152, 17x15px
- text "8" (p18) at 231,152, 9x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

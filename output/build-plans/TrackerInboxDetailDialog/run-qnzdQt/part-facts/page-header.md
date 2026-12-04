Contract rows, fixed by the build before you started (design element, kind, example value):
- e41 text "Weekly report export format"
- e43 text "Harness reports"
- e45 text "8f3c21a"
- e47 text "Blocked"

Look, read from the approved design by script and judged by the shared tester:
- text "Blocked" (e47): background var(--hx-color-warning-soft)
- 22px text: "Weekly report export format"
- 13px text: "Harness reports"
- 12.5px text: "8f3c21a"
- 11.5px text: "Blocked"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e40): 918x103px, background rgb(242,245,250), border-bottom 1px solid rgb(207,214,224), square corners, padding 24px 28px 18px 28px
- text "Blocked" (e47): 62x20px, background rgb(243,228,192), radius pill, padding 0px 8px 0px 8px, text rgb(110,76,18) 11.5px bold
- text "8f3c21a" (e45): text rgb(111,118,131) 12.5px regular
- text "Harness reports" (e43): text rgb(111,118,131) 13px regular
- text "Weekly report export format" (e41): text rgb(26,35,48) 22px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

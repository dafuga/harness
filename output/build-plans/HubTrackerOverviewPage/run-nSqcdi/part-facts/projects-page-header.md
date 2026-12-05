Contract rows, fixed by the build before you started (design element, kind, example value):
- e53 text "Projects"
- e54 text "New project"
- e54 button "New project"

Look, read from the approved design by script and judged by the shared tester:
- text "New project" (e54): background var(--hx-color-primary-fill)
- button "New project" (e54): background var(--hx-color-primary-fill), filled yellow (hue 44)
- icon beside "New project New project" (e55): <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
- 22px text: "Projects"
- 14px text: "New project"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "New project" (e54): 151x38px, background rgb(243,195,59), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px bold
- text "Projects" (e53): text rgb(13,26,38) 22px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-fill) = #f3c33b

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Projects" (p1) at 16,26, 120x30px
- text "New project" (p2) at 255,33, 102x18px
- button "New project" (p2) at 214,20, 160x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

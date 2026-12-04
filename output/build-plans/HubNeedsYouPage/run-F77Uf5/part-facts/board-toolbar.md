Contract rows, fixed by the build before you started (design element, kind, example value):
- e61 text "3 projects · 17 open tasks"
- e63 text "Search tasks"
- e67 text "New task"
- e67 button "New task"

Look, read from the approved design by script and judged by the shared tester:
- text "New task" (e67): background var(--hx-color-primary-fill)
- button "New task" (e67): background var(--hx-color-primary-fill), filled yellow (hue 44)
- icon beside "Search tasks Search tasks" (e64): <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14" stroke-linecap="round"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 14px text: "3 projects · 17 open tasks", "New task"
- 13px text: "Search tasks"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "New task" (e67): 103x36px, background rgb(243,195,59), border 1px solid rgb(243,195,59), radius 6px, padding 0px 14px 0px 14px, text rgb(13,26,38) 14px bold
- text "Search tasks" (e63): 220x36px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 6px, padding 0px 12px 0px 12px, text rgb(86,96,106) 13px regular
- text "3 projects · 17 open tasks" (e61): text rgb(86,96,106) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text-muted) = #56606a

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "3 projects · 17 open tasks" (e61)
- text "Search tasks" (e63)
- text "New task" (e67)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

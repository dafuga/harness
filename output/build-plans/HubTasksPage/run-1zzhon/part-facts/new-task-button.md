Contract rows, fixed by the build before you started (design element, kind, example value):
- e74 text "New task"
- e74 button "New task"

Look, read from the approved design by script and judged by the shared tester:
- text "New task" (e74): background var(--hx-color-primary-fill)
- button "New task" (e74): background var(--hx-color-primary-fill), filled yellow (hue 44)
- 14px text: "New task"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e74): 103x36px, background rgb(243,195,59), border 1px solid rgb(243,195,59), radius 6px, padding 0px 14px 0px 14px, text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "New task" (e74)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e13 text "Waiting for approval from a trusted device…"
- e14 text "Code expires in 4:32"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Waiting for approval from a trusted device…" (e11): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="40 20"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00
- 14px text: "Waiting for approval from a t...", "Code expires in 4:32"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Code expires in 4:32" (e14): text rgb(13,26,38) 14px bold
- text "Waiting for approval from a trusted device…" (e13): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-primary-ink) = #6b4a00

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Waiting for approval from a trusted device…" (p4) at 48,332, 299x18px
- text "Code expires in 4:32" (p5) at 48,359, 133x17px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

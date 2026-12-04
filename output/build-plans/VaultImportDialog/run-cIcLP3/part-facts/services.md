Contract rows, fixed by the build before you started (design element, kind, example value):
- e26 text "Services"
- e29 text "Service name"
- e30 text "example.com"

Look, read from the approved design by script and judged by the shared tester:
- one box (e27) around the 2 rows from text "Service name" (e29) to text "example.com" (e30)
- 14px text: "Service name", "example.com"
- 12px text: "Services"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Service name" (e29): text rgb(86,96,106) 14px regular
- text "example.com" (e30): text rgb(26,35,48) 14px bold
- text "Services" (e26): text rgb(86,96,106) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Services" (p11) at 21,366, 63x18px
- text "Service name" (p12) at 32,408, 88x19px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "example.com" (e30)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

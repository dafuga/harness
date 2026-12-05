Contract rows, fixed by the build before you started (design element, kind, example value):
- e236 text "Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R"

Look, read from the approved design by script and judged by the shared tester:
- 12px text: "Due first, then by time. A ti..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e236): 1155x38px, background rgb(242,239,227), border-left 2px solid rgb(243,195,59), square corners, padding 0px 0px 0px 9px, text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text-muted) = #56606a (board #5b6876)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Due first, then by time. A title opens the de..." (e236)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

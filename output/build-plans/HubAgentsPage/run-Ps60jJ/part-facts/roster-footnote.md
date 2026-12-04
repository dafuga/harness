Contract rows, fixed by the build before you started (design element, kind, example value):
- e124 text "Chief of Staff first, then agents that need you, working, idle, offline. Open chat opens the chat dock in the bottom-right corner; Add agent"

Look, read from the approved design by script and judged by the shared tester:
- 12px text: "Chief of Staff first, then ag..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e124): 1156x16px, border-left 1px solid rgb(178,184,191), square corners, padding 0px 0px 0px 9px, text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- text: var(--hx-color-text-muted) = #56606a (board #505c69)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Chief of Staff first, then agents that need y..." (e124)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

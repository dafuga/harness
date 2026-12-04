Contract rows, fixed by the build before you started (design element, kind, example value):
- e11 text "Add a login for npm"
- e13 text "Site"
- e14 text "npmjs.com"
- e16 text "Computer"
- e17 text "Studio Mac"

Look, read from the approved design by script and judged by the shared tester:
- 18px text: "Add a login for npm"
- 14px text: "Site", "npmjs.com", "Computer", "Studio Mac"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Add a login for npm" (e11): 541x38px, border-bottom 1px solid rgb(207,214,224), square corners, padding 0px 0px 16px 0px, text rgb(26,35,48) 18px bold
- text "Site" (e13): text rgb(86,96,106) 14px regular
- text "Computer" (e16): text rgb(86,96,106) 14px regular
- text "npmjs.com" (e14): text rgb(26,35,48) 14px bold
- text "Studio Mac" (e17): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Add a login for npm" (p3) at 33,128, 160x20px
- text "Site" (p4) at 33,175, 27x19px
- text "npmjs.com" (p5) at 277,175, 80x19px
- text "Computer" (p6) at 33,219, 70x19px
- text "Studio Mac" (p7) at 275,219, 82x19px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

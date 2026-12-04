Contract rows, fixed by the build before you started (design element, kind, example value):
- e11 text "Add a login for npm"
- e13 text "Site"
- e14 text "npmjs.com"
- e16 text "Computer"
- e17 text "Studio Mac"
- e19 text "Time left"
- e20 text "45s"

Look, read from the approved design by script and judged by the shared tester:
- text "45s" (e20): background var(--hx-color-primary-soft)
- one box (e10) around the 7 rows from text "Add a login for npm" (e11) to text "45s" (e20)
- 18px text: "Add a login for npm"
- 14px text: "Site", "npmjs.com", "Computer", "Studio Mac", "Time left", "45s"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e10): 583x211px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 12px, padding 20px 20px 20px 20px
- text "45s" (e20): 52x25px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius pill, padding 3px 12px 3px 12px, text rgb(107,74,0) 14px bold
- text "Add a login for npm" (e11): 541x38px, border-bottom 1px solid rgb(207,214,224), square corners, padding 0px 0px 16px 0px, text rgb(26,35,48) 18px bold
- text "Site" (e13): text rgb(86,96,106) 14px regular
- text "Time left" (e19): text rgb(86,96,106) 14px regular
- text "Computer" (e16): text rgb(86,96,106) 14px regular
- text "npmjs.com" (e14): text rgb(26,35,48) 14px bold
- text "Studio Mac" (e17): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)

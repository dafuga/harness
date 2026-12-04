Contract rows, fixed by the build before you started (design element, kind, example value):
- e42 text "2 duplicates merged"

Look, read from the approved design by script and judged by the shared tester:
- text "2 duplicates merged" (e42): background var(--hx-color-info-soft)
- 11px text: "2 duplicates merged"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e42): 145x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 2px 8px 2px 8px, text rgb(27,90,153) 11px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- border: var(--hx-color-info-line) = #b6c8db (board #9cc2e8)
- text: var(--hx-color-info-ink) = #1b5a99

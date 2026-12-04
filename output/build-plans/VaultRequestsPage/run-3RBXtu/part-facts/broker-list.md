Contract rows, fixed by the build before you started (design element, kind, example value):
- e55 text "Atlas-Mac"
- e56 text "Online, checked 12s ago"
- e60 text "dcnuc3"
- e61 text "Online, checked 40s ago"

Look, read from the approved design by script and judged by the shared tester:
- text "Online, checked 12s ago" (e56): background var(--hx-color-chip-run)
- text "Online, checked 40s ago" (e61): background var(--hx-color-chip-run)
- icon beside "Online, checked 12s ago Online, checked 12s ago" (e57) and 1 more like it: <svg viewBox="0 0 6 6"><circle cx="3" cy="3" r="3"/></svg>; 6x6px; colour var(--hx-color-success-ink) = #0c6645
- 13px text: "Atlas-Mac", "dcnuc3"
- 11px text: "Online, checked 12s ago", "Online, checked 40s ago"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Online, checked 12s ago" (e56): 163x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px bold
- text "Online, checked 40s ago" (e61): 165x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px bold
- text "dcnuc3" (e60): text rgb(13,26,38) 13px bold
- text "Atlas-Mac" (e55): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- icon: var(--hx-color-success-ink) = #0c6645

Contract rows, fixed by the build before you started (design element, kind, example value):
- e68 text "https://auth.openai.com/log-in"
- e68 link "https://auth.openai.com/log-in"

Look, read from the approved design by script and judged by the shared tester:
- icon (e65): <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 13.5px text: "https://auth.openai.com/log-in"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e64): 767x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px
- text "https://auth.openai.com/log-in" (e68): 767x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px, text rgb(27,90,153) 13.5px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-info-ink) = #1b5a99
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

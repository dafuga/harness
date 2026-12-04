Contract rows, fixed by the build before you started (design element, kind, example value):
- e196 text "Rotate OpenAI key"
- e203 text "Password for Personal account"

Look, read from the approved design by script and judged by the shared tester:
- one box (e195) around the 2 rows from text "Rotate OpenAI key" (e196) to text "Password for Personal account" (e203)
- icon beside "Password for Personal account" (e198): <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9"/><path d="M17 6l3 3"/><path d="M14 9l2 2"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00
- 15px text: "Password for Personal account"
- 13px text: "Rotate OpenAI key"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e195): 510x89px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 12px, padding 14px 16px 14px 16px
- text "Rotate OpenAI key" (e196): 137x26px, background rgb(227,230,235), radius pill, padding 4px 10px 4px 10px, text rgb(51,65,79) 13px bold
- text "Password for Personal account" (e203): text rgb(13,26,38) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- background: var(--hx-color-chip-grey) = #e3e6eb
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-primary-ink) = #6b4a00

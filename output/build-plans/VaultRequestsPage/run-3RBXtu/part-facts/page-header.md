Contract rows, fixed by the build before you started (design element, kind, example value):
- e43 text "Done"
- e43 button "Done"
- e44 text "Requests"
- e46 button "Refresh requests"

Look, read from the approved design by script and judged by the shared tester:
- icon (e47): <svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.5-3.5"/><path d="M13 2.5v3h-3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- 16px text: "Requests"
- 13px text: "Done"
- button "Refresh requests" (e46): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e42): 1208x56px, background rgb(242,239,227), border-bottom 1px solid rgb(207,214,224), square corners, padding 0px 24px 0px 24px
- button "Refresh requests" (e46): 32x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px
- text "Done" (e43): 59x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Requests" (e44): text rgb(13,26,38) 16px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-surface) = #f2f5fa
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

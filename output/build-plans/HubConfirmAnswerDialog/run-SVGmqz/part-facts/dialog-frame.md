Contract rows, fixed by the build before you started (design element, kind, example value):
- e196 text "Confirm answer"

Content slot dialog-body: 480x170 px at 480,424 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Confirm answer" (e193): <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.2"/><path d="M5.3 8.2l1.8 1.8 3.6-3.8"/></svg>; 16x16px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e192) of 32x32px, background var(--hx-color-primary-soft) = #fcf2d4, border 1px solid rgb(205,198,162), radius 8px
- 17px text: "Confirm answer"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e190): 480x228px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px
- text "Confirm answer" (e196): text rgb(26,35,48) 17px, font-weight 700, letter-spacing normal, line-height 22.1px (1.3)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- icon: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

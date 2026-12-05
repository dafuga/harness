Contract rows, fixed by the build before you started (design element, kind, example value):
- e194 text "Plans"
- e195 text "4 open · 1 done"
- e197 text "New plan"
- e197 button "New plan"
- e198 button "Close"

Content slot dialog-body: 1240x557 px at 100,238 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- one box (e191) around the 4 rows from text "Plans" (e194) to button "Close" (e198)
- a band (e192) behind the 4 rows from text "Plans" (e194) to button "Close" (e198): 1190x51px, border-bottom 1px solid rgb(201,196,172), square corners, padding 0px 0px 16px 0px, no background of its own (rgb(242,245,250) behind it)
- icon beside "New plan" (e199): <svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 3l8 8M11 3l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 20px text: "Plans"
- 13px text: "4 open · 1 done", "New plan"
- button "Close" (e198): its box is drawn 34x34px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e191): 1240x629px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 16px, padding 20px 24px 24px 24px
- button "Close" (e198): 34x34px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 9px
- text "New plan" (e197): 98x34px, background rgb(13,26,38), border 1px solid rgb(13,26,38), radius 9px, padding 0px 14px 0px 14px, text rgb(242,245,250) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Plans" (e194): text rgb(26,35,48) 20px, font-weight 600, letter-spacing normal, line-height 28px (1.4)
- text "4 open · 1 done" (e195): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-text) = #0d1a26
- border: var(--hx-color-text) = #0d1a26
- text: var(--panel) = #f2f5fa
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

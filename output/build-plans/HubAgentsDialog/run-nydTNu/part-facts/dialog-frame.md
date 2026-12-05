Contract rows, fixed by the build before you started (design element, kind, example value):
- e194 text "Agents"
- e195 text "3 working · 6 agents on 3 computers"
- e196 button "Close"

Content slot dialog-body: 1120x766 px at 160,130 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- one box (e191) around the 3 rows from text "Agents" (e194) to button "Close" (e196)
- a band (e192) behind the 3 rows from text "Agents" (e194) to button "Close" (e196): 1118x65px, background rgb(242,245,250), border-bottom 1px solid rgb(207,214,224), square corners, padding 16px 20px 16px 24px
- icon beside "Agents 3 working · 6 agents on 3 computers" (e197): <svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>; 14x14px; colour var(--hx-color-chip-grey-text) = #33414f
- 20px text: "Agents"
- 13px text: "3 working · 6 agents on 3 com..."
- button "Close" (e196): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e191): 1120x832px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 16px
- button "Close" (e196): 32x32px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Agents" (e194): text rgb(13,26,38) 20px, font-weight 650, letter-spacing normal, line-height 24px (1.2)
- text "3 working · 6 agents on 3 computers" (e195): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-surface-card) = #fafcfe
- icon: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

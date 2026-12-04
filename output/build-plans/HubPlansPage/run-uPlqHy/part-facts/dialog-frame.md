Contract rows, fixed by the build before you started (design element, kind, example value):
- e193 text "Plans"
- e194 text "4 open · 1 done"
- e196 text "New plan"
- e196 button "New plan"
- e199 button "Close"

Content slot dialog-body: 880x720 px at 280,162 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "New plan" (e196): background var(--hx-color-primary-fill)
- button "New plan" (e196): background var(--hx-color-primary-fill), filled yellow (hue 44)
- one box (e190) around the 4 rows from text "Plans" (e193) to button "Close" (e199)
- icon beside "New plan New plan" (e197): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "New plan New plan" (e200): <svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>; 14x14px; colour var(--hx-color-chip-grey-text) = #33414f
- 20px text: "Plans"
- 13px text: "4 open · 1 done", "New plan"
- button "Close" (e199): its box is drawn 34x34px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e190): 880x807px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 14px
- button "Close" (e199): 34x34px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px
- text "New plan" (e196): 108x34px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "4 open · 1 done" (e194): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Plans" (e193): text rgb(13,26,38) 20px, font-weight 700, letter-spacing normal, line-height 24px (1.2)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-line-strong) = #e2c262
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- icon: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

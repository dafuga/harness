Contract rows, fixed by the build before you started (design element, kind, example value):
- e193 text "[plan title]"
- e194 text "[project name] · [state label]"
- e195 button "Close"

Content slot dialog-body: 680x345 px at 380,352 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- one box (e190) around the 3 rows from text "[plan title]" (e193) to button "Close" (e195)
- icon beside "[plan title] [project name] · [state label]" (e196): <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>; 14x14px; colour var(--hx-color-text-dialog) = #1a2330
- 20px text: "[plan title]"
- 13px text: "[project name] · [state label]"
- button "Close" (e195): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e190): 680x436px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- button "Close" (e195): 32x32px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 1px 6px 1px 6px
- text "[project name] · [state label]" (e194): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "[plan title]" (e193): text rgb(26,35,48) 20px, font-weight 700, letter-spacing normal, line-height 26px (1.3)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-surface-card) = #fafcfe
- icon: var(--hx-color-text-dialog) = #1a2330

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

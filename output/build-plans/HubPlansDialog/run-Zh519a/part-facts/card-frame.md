Contract rows, fixed by the build before you started (design element, kind, example value):
- e217 text "Hub home redesign"
- e218 text "In review"
- e219 text "Harness · updated 20m"
- e223 text "2/5"
- e225 text "Agree the five sections"
- e228 text "Mockups at four widths"
- e231 text "Design review"
- e235 text "Open plan"
- e235 button "Open plan"
- e236 text "Discuss"
- e236 button "Discuss"

Look, read from the approved design by script and judged by the shared tester:
- text "In review" (e218): background var(--hx-color-chip-rec)
- e222, about 312x7px: painted yellow (hue 42)
- one box (e215) around the 9 rows from text "Hub home redesign" (e217) to button "Discuss" (e236)
- icon beside "Agree the five sections Agree the five sections" (e226): <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4.5" fill="currentColor"/></svg>; 10x10px; colour var(--hx-color-success-ink) = #0c6645
- icon beside "Mockups at four widths Mockups at four widths" (e229) and 1 more like it: <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.75" fill="transparent" stroke="currentColor" stroke-width="1.5"/></svg>; 10x10px; colour var(--hx-color-text-muted) = #56606a
- 15px text: "Hub home redesign"
- 13px text: "Agree the five sections", "Mockups at four widths", "Design review", "Open plan", "Discuss"
- 12px text: "In review", "Harness · updated 20m", "2/5"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e215): 387x228px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 12px, padding 16px 16px 16px 16px
- text "In review" (e218): 71x22px, background rgb(236,223,180), radius pill, padding 0px 9px 0px 9px, text rgb(94,69,0) 12px, font-weight 600, letter-spacing normal, line-height normal
- text "Open plan" (e235): 173x32px, background rgb(13,26,38), border 1px solid rgb(13,26,38), radius 9px, padding 0px 14px 0px 14px, text rgb(242,245,250) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Discuss" (e236): 173x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 9px, padding 0px 14px 0px 14px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "2/5" (e223): text rgb(26,35,48) 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
- text "Hub home redesign" (e217): text rgb(26,35,48) 15px, font-weight 600, letter-spacing normal, line-height 22px (1.47)
- text "Harness · updated 20m" (e219): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16px (1.33)
- text "Agree the five sections" (e225): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Mockups at four widths" (e228): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Design review" (e231): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-rec) = #ecdfb4
- text: var(--hx-color-chip-rec-text) = #5e4500
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-text) = #0d1a26
- border: var(--hx-color-text) = #0d1a26
- text: var(--panel) = #f2f5fa
- background: var(--hx-color-surface) = #f2f5fa
- background: var(--hx-gold) = #755200
- icon: var(--hx-color-success-ink) = #0c6645
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

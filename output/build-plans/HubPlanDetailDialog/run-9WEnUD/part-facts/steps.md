Contract rows, fixed by the build before you started (design element, kind, example value):
- e202 text "Steps · [done] of [total] complete"
- e208 text "[step title]"
- e213 text "[step title]"
- e217 text "[step title]"
- e221 text "[step title]"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "[step title]" (e205) and 1 more like it: <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="7.5"/><path d="M5.5 9.2l2.4 2.4 4.6-5"/></svg>; 18x18px; colour var(--hx-color-success-ink) = #0c6645
- icon beside "[step title]" (e215) and 1 more like it: <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="9" r="7.5"/></svg>; 18x18px; colour var(--hx-color-text-muted) = #56606a
- 15px text: "Steps · [done] of [total] com..."
- 14px text: "[step title]"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "[step title]" (e208): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "[step title]" (e213): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "[step title]" (e217): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "[step title]" (e221): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Steps · [done] of [total] complete" (e202): text rgb(26,35,48) 15px, font-weight 700, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- icon: var(--hx-color-success-ink) = #0c6645
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x640: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Steps · [done] of [total] complete" (p4) at 16,180, 244x18px: 15px, font-weight 700, letter-spacing normal, line-height 20px (1.33)
- text "[step title]" (p5) at 65,225, 71x18px: 15px, font-weight 400, letter-spacing normal, line-height 20px (1.33)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

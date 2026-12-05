Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 text "This is a {decision kind} decision. Answer {option label}?"
- e199 text "{decision kind}"
- e200 text "{option label}"
- e206 text "{option effect}"
- e208 text "Cancel"
- e208 button "Cancel"
- e209 text "Confirm answer"
- e209 button "Confirm answer"
- e196 text "Confirm answer"

Look, read from the approved design by script and judged by the shared tester:
- text "Confirm answer" (e209): background var(--hx-color-primary-tint)
- button "Confirm answer" (e209): background var(--hx-color-primary-tint), filled yellow (hue 46)
- one box (e190) around the 7 rows from text "Confirm answer" (e196) to button "Confirm answer" (e209): 480x228px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px
- a band (e207) behind the 2 rows from text "Cancel" (e208) to button "Confirm answer" (e209): 478x63px, background rgb(242,245,250), border-top 1px solid rgb(207,214,224), radius 10px, padding 14px 24px 14px 24px
- icon beside "{option effect}" (e202): <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4"/><circle cx="8" cy="4.9" r=".5" fill="currentColor"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Confirm answer" (e193): <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.2"/><path d="M5.3 8.2l1.8 1.8 3.6-3.8"/></svg>; 16x16px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e192) of 32x32px, background var(--hx-color-primary-soft) = #fcf2d4, border 1px solid rgb(205,198,162), radius 8px
- 17px text: "Confirm answer"
- 14px text: "This is a {decision kind} dec...", "{decision kind}", "{option label}"
- 13px text: "{option effect}", "Cancel", "Confirm answer"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Cancel" (e208): 77x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 7px, padding 8px 16px 8px 16px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 15.6px (1.2)
- text "Confirm answer" (e209): 134x34px, background rgb(251,235,188), border 1px solid rgb(226,194,98), radius 7px, padding 8px 16px 8px 16px, text rgb(107,74,0) 13px, font-weight 600, letter-spacing normal, line-height 15.6px (1.2)
- text "{option effect}" (e206): 430x42px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 19.5px (1.5)
- text "{option label}" (e200): text rgb(27,90,153) 14px, font-weight 600, letter-spacing normal, line-height 21.7px (1.55)
- text "{decision kind}" (e199): text rgb(26,35,48) 14px, font-weight 600, letter-spacing normal, line-height 21.7px (1.55)
- text "Confirm answer" (e196): text rgb(26,35,48) 17px, font-weight 700, letter-spacing normal, line-height 22.1px (1.3)
- text "This is a {decision kind} decision. Answer {o..." (e198): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height 21.7px (1.55)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-card) = #fafcfe
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-primary-ink) = #6b4a00
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)
- icon: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Confirm answer" (p1) at 48,41, 149x23px: 20px, font-weight 700, letter-spacing normal, line-height 26px (1.3)
- text "This is a {decision kind} decision. Answer {o..." (p2) at 31,99, 281x41px: 15px, font-weight 400, letter-spacing normal, line-height 22.5px (1.5)
- text "{option effect}" (p3) at 70,169, 98x18px: 15px, font-weight 400, letter-spacing normal, line-height 22.5px (1.5)
- text "Confirm answer" (p4) at 135,485, 120x18px: 16px, font-weight 600, letter-spacing normal, line-height normal
- text "Cancel" (p5) at 169,543, 52x18px: 16px, font-weight 600, letter-spacing normal, line-height normal
- button "Confirm answer" (p4) at 16,470, 358x48px
- button "Cancel" (p5) at 16,528, 358x48px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Decision summary: p2, p3
- Answer actions: p4, p5
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

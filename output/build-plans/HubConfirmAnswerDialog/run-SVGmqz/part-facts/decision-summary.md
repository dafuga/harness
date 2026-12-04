Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 text "This is a {decision kind} decision. Answer {option label}?"
- e199 text "{decision kind}"
- e200 text "{option label}"
- e206 text "{option effect}"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "{option effect}" (e202): <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4"/><circle cx="8" cy="4.9" r=".5" fill="currentColor"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 14px text: "This is a {decision kind} dec...", "{decision kind}", "{option label}"
- 13px text: "{option effect}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "{option effect}" (e206): 430x42px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px, text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 19.5px (1.5)
- text "{option label}" (e200): text rgb(27,90,153) 14px, font-weight 600, letter-spacing normal, line-height 21.7px (1.55)
- text "{decision kind}" (e199): text rgb(26,35,48) 14px, font-weight 600, letter-spacing normal, line-height 21.7px (1.55)
- text "This is a {decision kind} decision. Answer {o..." (e198): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height 21.7px (1.55)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "This is a {decision kind} decision. Answer {o..." (p2) at 31,99, 281x41px: 15px, font-weight 400, letter-spacing normal, line-height 22.5px (1.5)
- text "{option effect}" (p3) at 70,169, 98x18px: 15px, font-weight 400, letter-spacing normal, line-height 22.5px (1.5)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

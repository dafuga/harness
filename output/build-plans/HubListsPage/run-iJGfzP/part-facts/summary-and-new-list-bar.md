Contract rows, fixed by the build before you started (design element, kind, example value):
- e74 text "9 lists · 4 on Home · 55 items left"
- e75 text "New list"
- e75 link "New list"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "New list New list" (e76): <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- 14px text: "New list"
- 13px text: "9 lists · 4 on Home · 55 item..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "New list" (e75): 105x44px, border 1px solid rgb(178,184,191), radius 10px, padding 0px 14px 0px 14px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "9 lists · 4 on Home · 55 items left" (e74): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- border: var(--hx-color-border-strong) = #b2b8bf
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "9 lists · 4 on Home · 55 items left" (p8) at 16,154, 190x15px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "New list" (p9) at 306,153, 53x16px: 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- button "New list" (p9) at 269,140, 105x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

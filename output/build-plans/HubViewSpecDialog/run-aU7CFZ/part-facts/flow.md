Contract rows, fixed by the build before you started (design element, kind, example value):
- e200 text "Flow"
- e202 text "Session"
- e205 text "Queue"
- e208 text "Sender"
- e211 text "Phone"

Look, read from the approved design by script and judged by the shared tester:
- icon (e203) and 2 more like it: <svg width="20" height="12" viewBox="0 0 20 12"><path d="M0 6H17M12 1L18 6L12 11" fill="none" stroke="var(--muted)" stroke-width="1.5"/></svg>; 20x12px; colour var(--hx-color-text-muted) = #56606a
- 14px text: "Flow"
- 13px text: "Session", "Queue", "Sender", "Phone"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Session" (e202): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Queue" (e205): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Sender" (e208): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Phone" (e211): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Flow" (e200): text rgb(26,35,48) 14px, font-weight 700, letter-spacing normal, line-height 20.3px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Flow" (p5) at 16,206, 36x18px: 16px, font-weight 700, letter-spacing normal, line-height 23.2px (1.45)
- text "Session" (p6) at 27,247, 49x16px: 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Queue" (p7) at 127,247, 41x16px: 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Sender" (p8) at 220,247, 45x16px: 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Phone" (p9) at 318,247, 40x16px: 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

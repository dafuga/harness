Contract rows, fixed by the build before you started (design element, kind, example value):
- e166 text "Personal 4"
- e167 text "4"
- e170 text "Call the garage about the service"
- e171 text "Today 17:30 Car"
- e172 text "Today 17:30"
- e185 text "Pay the home insurance"
- e186 text "Tomorrow Due Thu 3 Dec"
- e187 text "Tomorrow"
- e200 text "Book the dentist"
- e201 text "Wed 2 Dec Health"
- e202 text "Wed 2 Dec"
- e215 text "Order a birthday present"
- e216 text "Mon 7 Dec Family"
- e217 text "Mon 7 Dec"

Look, read from the approved design by script and judged by the shared tester:
- text "Today 17:30" (e172): background var(--hx-color-info-soft)
- text "Tomorrow" (e187): background var(--hx-color-info-soft)
- one box (e165) around the 14 rows from text "Personal 4" (e166) to text "Mon 7 Dec" (e217)
- a band (e168) behind the 3 rows from text "Call the garage about the service" (e170) to text "Today 17:30" (e172): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e183) behind the 3 rows from text "Pay the home insurance" (e185) to text "Tomorrow" (e187): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e198) behind the 3 rows from text "Book the dentist" (e200) to text "Wed 2 Dec" (e202): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- icon beside "Call the garage about the service Car Car Tod..." (e176) and 3 more like it: <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e175) of 30x30px, border 1px solid rgb(51,65,79), radius pill
- icon beside "Call the garage about the service Car Car Tod..." (e180) and 3 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e179) of 30x30px, border 1px solid rgb(51,65,79), radius pill
- 12px text: "Personal 4", "4", "Call the garage about the ser...", "Pay the home insurance", "Book the dentist", "Order a birthday present"
- 10px text: "Today 17:30 Car", "Today 17:30", "Tomorrow Due Thu 3 Dec", "Tomorrow", "Wed 2 Dec Health", "Wed 2 Dec" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e165): 580x442px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px
- text "Tomorrow" (e187): 62x18px, background rgb(232,243,255), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Mon 7 Dec" (e217): 65x18px, background rgb(227,230,235), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Wed 2 Dec" (e202): 66x18px, background rgb(227,230,235), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Today 17:30" (e172): 70x18px, background rgb(232,243,255), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Personal 4" (e166): 578x42px, border-bottom 1px solid rgb(210,214,220), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "4" (e167): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Book the dentist" (e200): text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Wed 2 Dec Health" (e201): text rgb(86,96,106) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Pay the home insurance" (e185): text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- and 5 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-info-soft) = #e8f3ff (board #e3f1ff)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-chip-grey) = #e3e6eb
- icon: var(--hx-color-chip-grey-text) = #33414f
- border: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Personal" (p23) at 33,524, 68x20px: 16px, font-weight 600, letter-spacing normal, line-height 20.8px (1.3)
- text "4" (p24) at 109,526, 9x17px: 14px, font-weight 400, letter-spacing normal, line-height 19.6px (1.4)
- text "Call the garage about the service" (p25) at 33,566, 235x19px: 15px, font-weight 400, letter-spacing normal, line-height 18px (1.2)
- text "Today 17:30" (p26) at 42,591, 74x16px: 13px, font-weight 500, letter-spacing normal, line-height 13px (1)
- text "Car" (p27) at 133,592, 22x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Pay the home insurance" (p28) at 33,629, 171x19px: 15px, font-weight 400, letter-spacing normal, line-height 18px (1.2)
- text "Tomorrow" (p29) at 42,654, 63x16px: 13px, font-weight 500, letter-spacing normal, line-height 13px (1)
- text "Due Thu 3 Dec" (p30) at 122,655, 92x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Book the dentist" (e200)
- text "Wed 2 Dec Health" (e201)
- text "Wed 2 Dec" (e202)
- text "Order a birthday present" (e215)
- text "Mon 7 Dec Family" (e216)
- text "Mon 7 Dec" (e217)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

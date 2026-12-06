Contract rows, fixed by the build before you started (design element, kind, example value):
- e58 text "Work 7 · 2 due now"
- e59 text "7 · 2 due now"
- e62 text "Run the weekly approvals"
- e63 text "Due now Atlas · Weekly"
- e64 text "Due now"
- e77 text "Check the Birch payment balance"
- e78 text "Due now Birch · Daily"
- e79 text "Due now"
- e92 text "Renew the Cedar test build"
- e93 text "Today 18:00 Cedar"
- e94 text "Today 18:00"
- e107 text "Review the Delta store listing"
- e108 text "Tomorrow 09:00 Delta"
- e109 text "Tomorrow 09:00"
- e122 text "Send the Atlas invoice"
- e123 text "Wed 2 Dec Atlas · Monthly"
- e124 text "Wed 2 Dec"
- e137 text "Rotate the Birch signing key"
- e138 text "Fri 4 Dec Birch · Due Mon 7 Dec"
- e139 text "Fri 4 Dec"
- e152 text "Plan the Cedar January release"
- e153 text "Mon 7 Dec Cedar"
- e154 text "Mon 7 Dec"

Look, read from the approved design by script and judged by the shared tester:
- text "Due now" (e64): background var(--hx-color-warning-soft)
- text "Due now" (e79): background var(--hx-color-warning-soft)
- text "Today 18:00" (e94): background var(--hx-color-info-soft)
- text "Tomorrow 09:00" (e109): background var(--hx-color-info-soft)
- one box (e57) around the 23 rows from text "Work 7 · 2 due now" (e58) to text "Mon 7 Dec" (e154)
- a band (e60) behind the 3 rows from text "Run the weekly approvals" (e62) to text "Due now" (e64): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e75) behind the 3 rows from text "Check the Birch payment balance" (e77) to text "Due now" (e79): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e90) behind the 3 rows from text "Renew the Cedar test build" (e92) to text "Today 18:00" (e94): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e105) behind the 3 rows from text "Review the Delta store listing" (e107) to text "Tomorrow 09:00" (e109): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e120) behind the 3 rows from text "Send the Atlas invoice" (e122) to text "Wed 2 Dec" (e124): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e135) behind the 3 rows from text "Rotate the Birch signing key" (e137) to text "Fri 4 Dec" (e139): 578x57px, border-bottom 1px solid rgb(210,214,220), square corners, padding 6px 8px 6px 16px, no background of its own (rgb(242,245,250) behind it)
- icon beside "Run the weekly approvals Atlas · Weekly Atlas..." (e68) and 6 more like it: <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e67) of 30x30px, border 1px solid rgb(51,65,79), radius pill
- icon beside "Run the weekly approvals Atlas · Weekly Atlas..." (e72) and 6 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e71) of 30x30px, border 1px solid rgb(51,65,79), radius pill
- 12px text: "Work 7 · 2 due now", "7 · 2 due now", "Run the weekly approvals", "Check the Birch payment balance", "Renew the Cedar test build", "Review the Delta store listing" and 3 more
- 10px text: "Due now Atlas · Weekly", "Due now", "Due now Birch · Daily", "Today 18:00 Cedar", "Today 18:00", "Tomorrow 09:00 Delta" and 8 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e57): 580x442px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px
- text "Due now" (e64): 56x18px, background rgb(253,243,228), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Due now" (e79): 56x18px, background rgb(253,243,228), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Fri 4 Dec" (e139): 57x18px, background rgb(227,230,235), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Mon 7 Dec" (e154): 65x18px, background rgb(227,230,235), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Wed 2 Dec" (e124): 66x18px, background rgb(227,230,235), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Today 18:00" (e94): 71x18px, background rgb(232,243,255), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Tomorrow 09:00" (e109): 93x18px, background rgb(232,243,255), border 1px solid rgb(210,214,220), radius 3px, padding 1px 6px 1px 6px, text rgb(51,65,79) 10px, font-weight 400, letter-spacing normal, line-height 14px (1.4)
- text "Work 7 · 2 due now" (e58): 578x42px, border-bottom 1px solid rgb(210,214,220), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "7 · 2 due now" (e59): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- and 14 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-warning-soft) = #fdf3e4 (board #fdefd9)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-info-soft) = #e8f3ff (board #e3f1ff)
- background: var(--hx-color-chip-grey) = #e3e6eb
- icon: var(--hx-color-chip-grey-text) = #33414f
- border: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Work" (p8) at 33,147, 41x20px: 16px, font-weight 600, letter-spacing normal, line-height 20.8px (1.3)
- text "7 · 2 due now" (p9) at 82,149, 89x17px: 14px, font-weight 400, letter-spacing normal, line-height 19.6px (1.4)
- text "Run the weekly approvals" (p10) at 33,189, 182x19px: 15px, font-weight 400, letter-spacing normal, line-height 18px (1.2)
- text "Due now" (p11) at 42,214, 55x16px: 13px, font-weight 500, letter-spacing normal, line-height 13px (1)
- text "Atlas · Weekly" (p12) at 114,215, 86x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Check the Birch payment balance" (p13) at 33,252, 178x37px: 15px, font-weight 400, letter-spacing normal, line-height 18px (1.2)
- text "Birch · Daily" (p15) at 114,296, 72x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Renew the Cedar test build" (p16) at 33,333, 191x19px: 15px, font-weight 400, letter-spacing normal, line-height 18px (1.2)
- text "Today 18:00" (p17) at 42,358, 76x16px: 13px, font-weight 500, letter-spacing normal, line-height 13px (1)
- text "Cedar" (p18) at 135,359, 37x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Review the Delta store listing" (p19) at 33,396, 205x19px: 15px, font-weight 400, letter-spacing normal, line-height 18px (1.2)
- text "Tomorrow 09:00" (p20) at 42,421, 104x16px: 13px, font-weight 500, letter-spacing normal, line-height 13px (1)
- text "Delta" (p21) at 163,422, 32x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Send the Atlas invoice" (e122)
- text "Wed 2 Dec Atlas · Monthly" (e123)
- text "Wed 2 Dec" (e124)
- text "Rotate the Birch signing key" (e137)
- text "Fri 4 Dec Birch · Due Mon 7 Dec" (e138)
- text "Fri 4 Dec" (e139)
- text "Plan the Cedar January release" (e152)
- text "Mon 7 Dec" (e154)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

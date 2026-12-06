Contract rows, fixed by the build before you started (design element, kind, example value):
- e38 text "Reminders"
- e40 text "Laptop overloaded"
- e44 text "3 need you"
- e46 text "2 reminders due"
- e49 text "1 login needed"

Look, read from the approved design by script and judged by the shared tester:
- text "Laptop overloaded" (e40): background var(--hx-color-warning-soft)
- text "3 need you" (e44): background var(--hx-color-chip-need)
- text "2 reminders due" (e46): background var(--hx-color-warning-soft)
- text "1 login needed" (e49): background var(--hx-color-info-soft)
- e45, about 6x7px: painted red (hue 357)
- icon beside "Laptop overloaded Laptop overloaded" (e41): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "2 reminders due 2 reminders due" (e47): <svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "1 login needed 1 login needed" (e50): <svg viewBox="0 0 24 24"><path d="M14 4h6v16h-6M10 8l4 4-4 4M14 12H3"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- 18px text: "Reminders"
- 11px text: "Laptop overloaded", "3 need you", "2 reminders due", "1 login needed"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e37): 1220x64px, border-bottom 1px solid rgb(210,214,220), square corners, padding 0px 25px 0px 25px
- text "3 need you" (e44): 98x36px, background rgb(243,221,225), border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 11px, font-weight 400, letter-spacing normal, line-height 15.4px (1.4)
- text "1 login needed" (e49): 123x36px, background rgb(232,243,255), border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 11px, font-weight 400, letter-spacing normal, line-height 15.4px (1.4)
- text "2 reminders due" (e46): 133x36px, background rgb(253,243,228), border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 11px, font-weight 400, letter-spacing normal, line-height 15.4px (1.4)
- text "Laptop overloaded" (e40): 146x36px, background rgb(253,243,228), border 1px solid rgb(178,184,191), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 11px, font-weight 400, letter-spacing normal, line-height 15.4px (1.4)
- text "Reminders" (e38): text rgb(13,26,38) 18px, font-weight 600, letter-spacing normal, line-height 25.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-warning-soft) = #fdf3e4 (board #fdefd9)
- border: var(--hx-color-border-strong) = #b2b8bf
- background: var(--hx-color-chip-need) = #f3dde1 (board #fcddde)
- background: var(--hx-color-info-soft) = #e8f3ff (board #e3f1ff)
- background: var(--hx-color-error-fill) = #d9373f
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this layout part is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Reminders" (p1) at 16,16, 105x24px: 20px, font-weight 700, letter-spacing normal, line-height 24px (1.2)
- text "1" (p2) at 236,13, 6x12px: 11px, font-weight 700, letter-spacing normal, line-height 18px (1.64)
- text "3" (p3) at 280,13, 6x12px: 11px, font-weight 700, letter-spacing normal, line-height 18px (1.64)
- text "2" (p4) at 324,13, 6x12px: 11px, font-weight 700, letter-spacing normal, line-height 18px (1.64)
- button "1 laptop overloaded" (p6) at 206,6, 44x44px
- button "3 need you" (p7) at 250,6, 44x44px
- button "2 reminders due" (p8) at 294,6, 44x44px
- button "1 login needed" (p9) at 338,6, 44x44px
- icon beside "1" (pi1): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
- icon beside "3" (pi2): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/></svg>
- icon beside "2" (pi3): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>
- icon beside "1" (pi4): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M4 12h11M11 8l4 4-4 4"/></svg>
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

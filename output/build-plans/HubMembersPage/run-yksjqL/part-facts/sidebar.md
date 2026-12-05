Contract rows, fixed by the build before you started (design element, kind, example value):
- e4 text "Harness Hub"
- e7 text "Home"
- e10 text "Tasks"
- e13 text "Reminders"
- e17 text "Lists"
- e20 text "Agents"
- e24 text "Projects"
- e27 text "Scheduled"
- e31 text "Plans"
- e36 text "Settings"

Content slot page-content: 1208x640 px at 232,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- e3, about 18x18px: painted yellow (hue 44)
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><path d="M3 4h10M3 8h10M3 12h6"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Reminders Reminders" (e14): <svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1H3z"/><path d="M6.5 13.5h3"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Lists Lists" (e18): <svg viewBox="0 0 16 16"><path d="M5 4h8M5 8h8M5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Agents Agents" (e21): <svg viewBox="0 0 16 16"><circle cx="8" cy="6" r="3"/><path d="M3 14a5 5 0 0 1 10 0"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Projects Projects" (e25): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Scheduled Scheduled" (e28): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Plans Plans" (e32): <svg viewBox="0 0 16 16"><rect x="3.5" y="2.5" width="9" height="11" rx="1.5"/><path d="M6 6h4M6 9h4"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Settings Settings" (e37): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Lists", "Agents", "Projects" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e1): 232x640px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 24px 16px 24px 16px
- text "Projects" (e24): 199x36px, background rgb(236,237,238), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Harness Hub" (e4): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- text "Home" (e7): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Tasks" (e10): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Reminders" (e13): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Lists" (e17): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Agents" (e20): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Scheduled" (e27): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Plans" (e31): text rgb(59,70,80) 14px, font-weight 400, letter-spacing normal, line-height normal
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-selected) = #ecedee
- background: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-text-supporting) = #3b4650
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

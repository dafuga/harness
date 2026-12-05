Contract rows, fixed by the build before you started (design element, kind, example value):
- e9 text "Home"
- e14 text "Tasks"
- e20 text "Reminders"
- e26 text "Agents"
- e31 text "Projects"
- e37 text "Scheduled"
- e43 text "Plans"
- e50 text "Settings"

Content slot page-content: 1220x2000 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Home" (e7): <svg viewBox="0 0 16 16"><path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Tasks" (e12): <svg viewBox="0 0 16 16"><path d="M3 4h10M3 8h10M3 12h6"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Reminders" (e17): <svg viewBox="0 0 16 16"><path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1.5H3z"/><path d="M6.5 14.5a1.5 1.5 0 0 0 3 0"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Agents" (e23): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 2.5V5M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Projects" (e29): <svg viewBox="0 0 16 16"><path d="M2.5 4.5A1 1 0 0 1 3.5 3.5H6l1.5 1.5h5a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Scheduled" (e34): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Plans" (e40): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3V13a.5.5 0 0 1-.5.5h-7A.5.5 0 0 1 4 13z"/><path d="M6 9h4M6 11.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Settings" (e46): <svg viewBox="0 0 16 16"><path d="M3 5h5M12 5h1M3 11h1M8 11h5"/><circle cx="10" cy="5" r="1.5"/><circle cx="6" cy="11" r="1.5"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- 14px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x2000px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 20px 12px 20px 12px
- text "Plans" (e43): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Tasks" (e14): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Home" (e9): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Agents" (e26): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Projects" (e31): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Settings" (e50): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Reminders" (e20): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Scheduled" (e37): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

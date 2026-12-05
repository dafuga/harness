Contract rows, fixed by the build before you started (design element, kind, example value):
- e5 text "Harness Hub"
- e7 text "Home"
- e7 link "Home"
- e10 text "Tasks"
- e10 link "Tasks"
- e13 text "Reminders"
- e13 link "Reminders"
- e17 text "Agents"
- e17 link "Agents"
- e21 text "Projects"
- e21 link "Projects"
- e24 text "Scheduled"
- e24 link "Scheduled"
- e28 text "Plans"
- e28 link "Plans"
- e33 text "Settings"
- e33 link "Settings"

Content slot page-content: 1220x800 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- e4, about 8x9px: painted yellow (hue 44)
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><path d="M3 3h3v10H3zM10 3h3v10h-3z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Reminders Reminders" (e14): <svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3z"/><path d="M6.5 14h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Agents Agents" (e18): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 3v2M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Projects Projects" (e22): <svg viewBox="0 0 16 16"><path d="M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Scheduled Scheduled" (e25): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v3M10.5 2v3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Plans Plans" (e29): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4z"/><path d="M6.5 9h3M6.5 11.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Settings Settings" (e34): <svg viewBox="0 0 16 16"><path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.5"/><circle cx="10" cy="11" r="1.5"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 14px text: "Harness Hub"
- 13px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x800px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 20px 12px 20px 12px
- text "Settings" (e33): 195x34px, background rgb(228,232,237), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height 18.2px (1.4)
- text "Harness Hub" (e5): text rgb(13,26,38) 14px, font-weight 700, letter-spacing normal, line-height 19.6px (1.4)
- text "Home" (e7): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Tasks" (e10): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Reminders" (e13): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Agents" (e17): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Projects" (e21): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Scheduled" (e24): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Plans" (e28): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- background: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

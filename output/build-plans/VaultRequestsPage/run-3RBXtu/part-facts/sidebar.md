Contract rows, fixed by the build before you started (design element, kind, example value):
- e7 text "Home"
- e10 text "Tasks"
- e15 text "Reminders"
- e19 text "Agents"
- e24 text "Projects"
- e27 text "Scheduled"
- e31 text "Plans"
- e36 text "Settings"

Content slot page-content: 1208x640 px at 232,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon (e4): <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>; 10x10px; colour var(--hx-color-primary-fill) = #f3c33b
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="3" height="10" rx=".6"/><rect x="6.5" y="3" width="3" height="10" rx=".6"/><path d="M11.2 3.4l2.3.6-1.9 9.2-2.3-.6z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Reminders Reminders" (e16): <svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.3H3z"/><path d="M6.5 13.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Agents Agents" (e20): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 5V3"/><path d="M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Projects Projects" (e25): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Scheduled Scheduled" (e28): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Plans Plans" (e32): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4z"/><path d="M6.5 9h3M6.5 11.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Settings Settings" (e37): <svg viewBox="0 0 16 16"><path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.5"/><circle cx="10" cy="11" r="1.5"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- 13px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 232x640px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 18px 12px 18px 12px
- text "Home" (e7): text rgb(51,65,79) 13px regular
- text "Tasks" (e10): text rgb(51,65,79) 13px regular
- text "Reminders" (e15): text rgb(51,65,79) 13px regular
- text "Agents" (e19): text rgb(51,65,79) 13px regular
- text "Projects" (e24): text rgb(51,65,79) 13px regular
- text "Scheduled" (e27): text rgb(51,65,79) 13px regular
- text "Plans" (e31): text rgb(51,65,79) 13px regular
- text "Settings" (e36): text rgb(51,65,79) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

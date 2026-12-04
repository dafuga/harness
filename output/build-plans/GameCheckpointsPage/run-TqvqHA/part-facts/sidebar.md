Contract rows, fixed by the build before you started (design element, kind, example value):
- e3 text "Harness Hub"
- e5 text "Home"
- e8 text "Tasks"
- e13 text "Reminders"
- e17 text "Agents"
- e21 text "Projects"
- e24 text "Scheduled"
- e28 text "Plans"
- e32 text "Settings"

Content slot page-content: 1220x680 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- e4, about 10x11px: painted yellow (hue 44)
- icon beside "Home Home" (e6): <svg viewBox="0 0 16 16"><path d="M2.5 7.5L8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>
- icon beside "Tasks Tasks" (e9): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="3" height="10" rx=".5"/><rect x="6.5" y="3" width="3" height="6" rx=".5"/><rect x="10.5" y="3" width="3" height="8" rx=".5"/></svg>
- icon beside "Reminders Reminders" (e14): <svg viewBox="0 0 16 16"><path d="M4 11V7.5a4 4 0 0 1 8 0V11l1 1.5H3z"/><path d="M6.5 13.5a1.5 1.5 0 0 0 3 0"/></svg>
- icon beside "Agents Agents" (e18): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 5V2.5M6 9h.01M10 9h.01"/></svg>
- icon beside "Projects Projects" (e22): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.7l1.3 1.5h5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled Scheduled" (e25): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v3M10.5 2v3"/></svg>
- icon beside "Plans Plans" (e29): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4z"/><path d="M6.5 9h4M6.5 11.5h4"/></svg>
- icon beside "Settings Settings" (e33): <svg viewBox="0 0 16 16"><path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.5"/><circle cx="10" cy="11" r="1.5"/></svg>
- 13px text: "Harness Hub", "Home", "Tasks", "Reminders", "Agents", "Projects" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x680px, background rgb(242,245,250), border-right 1px solid rgb(212,218,227), square corners, padding 20px 12px 20px 12px
- text "Projects" (e21): 195x34px, background rgb(224,230,239), radius 8px, padding 8px 10px 8px 10px, text rgb(13,26,38) 13px bold
- text "Home" (e5): text rgb(51,65,79) 13px regular
- text "Tasks" (e8): text rgb(51,65,79) 13px regular
- text "Reminders" (e13): text rgb(51,65,79) 13px regular
- text "Agents" (e17): text rgb(51,65,79) 13px regular
- text "Scheduled" (e24): text rgb(51,65,79) 13px regular
- text "Plans" (e28): text rgb(51,65,79) 13px regular
- text "Settings" (e32): text rgb(51,65,79) 13px regular
- text "Harness Hub" (e3): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

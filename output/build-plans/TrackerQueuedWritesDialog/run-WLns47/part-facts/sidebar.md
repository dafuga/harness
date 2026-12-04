Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e11 text "Home"
- e16 text "Tasks"
- e21 text "Reminders"
- e26 text "Agents"
- e30 text "Projects"
- e35 text "Scheduled"
- e40 text "Plans"
- e45 text "Settings"

Content slot page-content: 1220x720 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 16 16"><rect x="1" y="1" width="14" height="14" rx="4"/></svg>
- icon beside "Home" (e9): <svg viewBox="0 0 20 20"><path d="M3 9l7-6 7 6v8a1 1 0 0 1-1 1h-4v-5H8v5H4a1 1 0 0 1-1-1z"/></svg>
- icon beside "Tasks" (e13): <svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="3"/><path d="M7 10l2 2 4-4"/></svg>
- icon beside "Reminders" (e18): <svg viewBox="0 0 20 20"><path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 2h-13z"/><path d="M8.5 17.5a1.5 1.5 0 0 0 3 0"/></svg>
- icon beside "Agents" (e23): <svg viewBox="0 0 20 20"><rect x="4" y="6" width="12" height="10" rx="3"/><path d="M10 3v3M7.5 11h.01M12.5 11h.01"/></svg>
- icon beside "Projects" (e28): <svg viewBox="0 0 20 20"><path d="M3 6a1 1 0 0 1 1-1h4l2 2h6a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled" (e32): <svg viewBox="0 0 20 20"><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 3v3M13 3v3"/></svg>
- icon beside "Plans" (e37): <svg viewBox="0 0 20 20"><path d="M4 5l4-2 4 2 4-2v12l-4 2-4-2-4 2z"/><path d="M8 3v12M12 5v12"/></svg>
- icon beside "Settings" (e42): <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="2.5"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/></svg>
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x720px, background rgb(242,240,231), border-right 1px solid rgb(217,213,196), square corners, padding 20px 14px 20px 14px
- text "Tasks" (e16): 191x37px, background rgb(242,238,223), border 1px solid rgb(217,213,196), radius 8px, padding 9px 10px 9px 10px, text rgb(26,35,48) 14px bold
- text "Plans" (e40): text rgb(51,65,79) 14px regular
- text "Home" (e11): text rgb(51,65,79) 14px regular
- text "Agents" (e26): text rgb(51,65,79) 14px regular
- text "Projects" (e30): text rgb(51,65,79) 14px regular
- text "Settings" (e45): text rgb(51,65,79) 14px regular
- text "Reminders" (e21): text rgb(51,65,79) 14px regular
- text "Scheduled" (e35): text rgb(51,65,79) 14px regular
- text "Harness Hub" (e6): text rgb(26,35,48) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

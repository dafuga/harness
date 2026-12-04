Contract rows, fixed by the build before you started (design element, kind, example value):
- e7 text "Home"
- e7 button "Home"
- e10 text "Tasks"
- e10 button "Tasks"
- e15 text "Reminders"
- e15 button "Reminders"
- e19 text "Agents"
- e19 button "Agents"
- e23 text "Projects"
- e23 button "Projects"
- e26 text "Scheduled"
- e26 button "Scheduled"
- e30 text "Plans"
- e30 button "Plans"
- e35 text "Settings"
- e35 button "Settings"

Content slot page-content: 1220x640 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon (e4): <svg viewBox="0 0 16 16"><rect x="1" y="1" width="14" height="14" rx="4"/></svg>
- icon beside "Home Home" (e8): <svg viewBox="0 0 24 24"><path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z"/></svg>
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 24 24"><rect x="4" y="5" width="4" height="14" rx="1"/><rect x="10" y="5" width="4" height="9" rx="1"/><rect x="16" y="5" width="4" height="11" rx="1"/></svg>
- icon beside "Reminders Reminders" (e16): <svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20h4"/></svg>
- icon beside "Agents Agents" (e20): <svg viewBox="0 0 24 24"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V5M9 13h.01M15 13h.01"/></svg>
- icon beside "Projects Projects" (e24): <svg viewBox="0 0 24 24"><path d="M4 7a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled Scheduled" (e27): <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>
- icon beside "Plans Plans" (e31): <svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>
- icon beside "Settings Settings" (e36): <svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>
- 14px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x640px, background rgb(242,245,250), border-right 1px solid rgb(212,218,227), square corners, padding 20px 12px 20px 12px
- text "Projects" (e23): 195x36px, background rgb(224,230,239), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 14px bold
- text "Home" (e7): text rgb(51,65,79) 14px regular
- text "Tasks" (e10): text rgb(51,65,79) 14px regular
- text "Reminders" (e15): text rgb(51,65,79) 14px regular
- text "Agents" (e19): text rgb(51,65,79) 14px regular
- text "Scheduled" (e26): text rgb(51,65,79) 14px regular
- text "Plans" (e30): text rgb(51,65,79) 14px regular
- text "Settings" (e35): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

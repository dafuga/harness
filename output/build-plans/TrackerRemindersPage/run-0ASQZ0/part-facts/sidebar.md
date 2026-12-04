Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e11 text "Home"
- e16 text "Tasks"
- e21 text "Reminders"
- e25 text "Lists"
- e30 text "Agents"
- e34 text "Projects"
- e39 text "Scheduled"
- e44 text "Plans"
- e51 text "Settings"

Content slot page-content: 1208x680 px at 232,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 20 20"><rect x="2" y="2" width="16" height="16" rx="5"/></svg>
- icon beside "Home" (e9): <svg viewBox="0 0 20 20"><path d="M3 9.5 10 4l7 5.5V16H3z"/></svg>
- icon beside "Tasks" (e13): <svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="3"/><path d="M7 10l2 2 4-4"/></svg>
- icon beside "Reminders" (e18): <svg viewBox="0 0 20 20"><path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 1.5h-13z"/><path d="M8.5 17.5a1.5 1.5 0 0 0 3 0"/></svg>
- icon beside "Lists" (e23): <svg viewBox="0 0 20 20"><path d="M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01"/></svg>
- icon beside "Agents" (e27): <svg viewBox="0 0 20 20"><rect x="4" y="6" width="12" height="10" rx="3"/><path d="M10 3v3M7.5 11h.01M12.5 11h.01"/></svg>
- icon beside "Projects" (e32): <svg viewBox="0 0 20 20"><path d="M3 6a2 2 0 0 1 2-2h3l2 2h5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
- icon beside "Scheduled" (e36): <svg viewBox="0 0 20 20"><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 3v3M13 3v3"/></svg>
- icon beside "Plans" (e41): <svg viewBox="0 0 20 20"><path d="M5 3h7l3 3v11H5z"/><path d="M8 10h5M8 13h5"/></svg>
- icon beside "Settings" (e47): <svg viewBox="0 0 20 20"><path d="M3 6h8M15 6h2M3 14h2M9 14h8"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/></svg>
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Lists", "Agents", "Projects" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 232x680px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 20px 14px 20px 14px
- text "Reminders" (e21): 203x36px, background rgb(254,248,231), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 14px bold
- text "Lists" (e25): text rgb(59,70,80) 14px regular
- text "Plans" (e44): text rgb(59,70,80) 14px regular
- text "Tasks" (e16): text rgb(59,70,80) 14px regular
- text "Home" (e11): text rgb(59,70,80) 14px regular
- text "Agents" (e30): text rgb(59,70,80) 14px regular
- text "Projects" (e34): text rgb(59,70,80) 14px regular
- text "Settings" (e51): text rgb(59,70,80) 14px regular
- text "Scheduled" (e39): text rgb(59,70,80) 14px regular
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

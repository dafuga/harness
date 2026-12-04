Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e10 text "Home"
- e10 link "Home"
- e14 text "Tasks"
- e14 link "Tasks"
- e20 text "Reminders"
- e20 link "Reminders"
- e25 text "Agents"
- e25 link "Agents"
- e30 text "Projects"
- e30 link "Projects"
- e34 text "Scheduled"
- e34 link "Scheduled"
- e39 text "Plans"
- e39 link "Plans"
- e45 text "Settings"
- e45 link "Settings"

Content slot page-content: 1220x680 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>
- icon beside "Home Home" (e11): <svg viewBox="0 0 16 16"><path d="M2.5 7 8 2.8 13.5 7v6a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>
- icon beside "Tasks Tasks" (e15): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="3" height="10" rx=".7"/><rect x="6.5" y="3" width="3" height="6" rx=".7"/><rect x="10.5" y="3" width="3" height="8" rx=".7"/></svg>
- icon beside "Reminders Reminders" (e21): <svg viewBox="0 0 16 16"><path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1 1.5H3z"/><path d="M6.5 13.5a1.5 1.5 0 0 0 3 0"/></svg>
- icon beside "Agents Agents" (e26): <svg viewBox="0 0 16 16"><rect x="3.5" y="5" width="9" height="7.5" rx="2"/><path d="M8 5V2.8M6.2 8.8h.01M9.8 8.8h.01"/></svg>
- icon beside "Projects Projects" (e31): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.7l1.4 1.5h4.9a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled Scheduled" (e35): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"/></svg>
- icon beside "Plans Plans" (e40): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3V13a.5.5 0 0 1-.5.5h-7A.5.5 0 0 1 4 13z"/><path d="M6.5 8.5h3M6.5 11h3"/></svg>
- icon beside "Settings Settings" (e46): <svg viewBox="0 0 16 16"><path d="M2.5 5h6M12.5 5h1M2.5 11h1.5M8.5 11h5"/><circle cx="10.5" cy="5" r="2"/><circle cx="6.5" cy="11" r="2"/></svg>
- 15px text: "Harness Hub"
- 13px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x680px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 18px 12px 18px 12px
- text "Harness Hub" (e6): text rgb(13,26,38) 15px bold
- text "Home" (e10): text rgb(51,65,79) 13px regular
- text "Tasks" (e14): text rgb(51,65,79) 13px regular
- text "Reminders" (e20): text rgb(51,65,79) 13px regular
- text "Agents" (e25): text rgb(51,65,79) 13px regular
- text "Projects" (e30): text rgb(51,65,79) 13px regular
- text "Scheduled" (e34): text rgb(51,65,79) 13px regular
- text "Plans" (e39): text rgb(51,65,79) 13px regular
- text "Settings" (e45): text rgb(51,65,79) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

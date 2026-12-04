Contract rows, fixed by the build before you started (design element, kind, example value):
- e3 text "Harness Hub"
- e7 text "Home"
- e10 text "Tasks"
- e14 text "Reminders"
- e18 text "Lists"
- e21 text "Agents"
- e25 text "Projects"
- e28 text "Scheduled"
- e32 text "Plans"
- e37 text "Settings"

Content slot page-content: 1208x640 px at 232,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- e4, about 14x15px: painted yellow (hue 44)
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8l1.8 1.8 3.2-3.6"/></svg>
- icon beside "Reminders Reminders" (e15): <svg viewBox="0 0 16 16"><path d="M4 11.5V7.5a4 4 0 0 1 8 0v4l1 1H3z"/><path d="M6.8 14.2h2.4"/></svg>
- icon beside "Lists Lists" (e19): <svg viewBox="0 0 16 16"><path d="M2.5 4h1M2.5 8h1M2.5 12h1M5.5 4h8M5.5 8h8M5.5 12h8"/></svg>
- icon beside "Agents Agents" (e22): <svg viewBox="0 0 16 16"><circle cx="8" cy="5.5" r="2.8"/><path d="M3 13.5c.8-2.4 2.8-3.5 5-3.5s4.2 1.1 5 3.5"/></svg>
- icon beside "Projects Projects" (e26): <svg viewBox="0 0 16 16"><path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.7H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled Scheduled" (e29): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v2.5M10.5 2v2.5"/></svg>
- icon beside "Plans Plans" (e33): <svg viewBox="0 0 16 16"><path d="M2.5 4 6 2.8l4 1.4 3.5-1.2v9.8L10 13.2 6 11.8l-3.5 1.2z"/><path d="M6 2.8v9M10 4.2v9"/></svg>
- icon beside "Settings Settings" (e38): <svg viewBox="0 0 16 16"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="6" cy="4" r="1.4"/><circle cx="10.5" cy="8" r="1.4"/><circle cx="5.5" cy="12" r="1.4"/></svg>
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Lists", "Agents", "Projects" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Look not read by script: look was not read by script for t3, t8, t14, t20, t26, t29 (t3 is at 48,29 95x18 in the plan and at 48,29 95x19 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 232x640px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 22px 14px 22px 14px
- text "Tasks" (e10): 203x38px, background rgb(236,237,238), radius 8px, padding 9px 12px 9px 12px, text rgb(13,26,38) 14px bold
- text "Harness Hub" (e3): text rgb(13,26,38) 15px bold
- text "Home" (e7): text rgb(59,70,80) 14px regular
- text "Reminders" (e14): text rgb(59,70,80) 14px regular
- text "Agents" (e21): text rgb(59,70,80) 14px regular
- text "Plans" (e32): text rgb(59,70,80) 14px regular
- text "Settings" (e37): text rgb(59,70,80) 14px regular
- text "Lists" (e18): text rgb(59,70,80) 14px regular
- text "Projects" (e25): text rgb(59,70,80) 14px regular
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-selected) = #ecedee
- background: var(--hx-color-primary-fill) = #f3c33b

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

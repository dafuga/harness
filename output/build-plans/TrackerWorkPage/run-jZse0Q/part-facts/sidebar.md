Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e10 text "Home"
- e10 link "Home"
- e14 text "Tasks"
- e14 link "Tasks"
- e19 text "Reminders"
- e19 link "Reminders"
- e24 text "Lists"
- e24 link "Lists"
- e28 text "Agents"
- e28 link "Agents"
- e33 text "Projects"
- e33 link "Projects"
- e37 text "Scheduled"
- e37 link "Scheduled"
- e42 text "Plans"
- e42 link "Plans"
- e48 text "Settings"
- e48 link "Settings"

Content slot page-content: 1208x1000 px at 232,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 18 18"><rect x="1" y="1" width="16" height="16" rx="4"/></svg>
- icon beside "Home Home" (e11): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5h-3V10H6v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>
- icon beside "Tasks Tasks" (e15): <svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.3 8.2 7.1 10l3.7-3.8"/></svg>
- icon beside "Reminders Reminders" (e20): <svg viewBox="0 0 16 16"><path d="M4 11.2V7.4a4 4 0 0 1 8 0v3.8l1 1.3H3z"/><path d="M6.6 14h2.8"/></svg>
- icon beside "Lists Lists" (e25): <svg viewBox="0 0 16 16"><path d="M2.5 4h1.2M2.5 8h1.2M2.5 12h1.2M6 4h7.5M6 8h7.5M6 12h7.5"/></svg>
- icon beside "Agents Agents" (e29): <svg viewBox="0 0 16 16"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5"/><path d="M6.5 2.5v2M9.5 2.5v2M6.5 11.5v2M9.5 11.5v2M2.5 6.5h2M2.5 9.5h2M11.5 6.5h2M11.5 9.5h2"/></svg>
- icon beside "Projects Projects" (e34): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.6h5a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled Scheduled" (e38): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.7h11M5.5 2v2.4M10.5 2v2.4"/></svg>
- icon beside "Plans Plans" (e43): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4z"/><path d="M6.5 8.5h3M6.5 11h3"/></svg>
- icon beside "Settings Settings" (e49): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2"/><path d="M8 2.5v1.7M8 11.8v1.7M2.5 8h1.7M11.8 8h1.7M4.2 4.2l1.2 1.2M10.6 10.6l1.2 1.2M4.2 11.8l1.2-1.2M10.6 5.4l1.2-1.2"/></svg>
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Lists", "Agents", "Projects" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 232x1000px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 22px 14px 18px 14px
- text "Plans" (e42): 203x36px, background rgb(236,237,238), radius 8px, padding 0px 12px 0px 12px, text rgb(13,26,38) 14px bold
- text "Settings" (e48): 203x49px, border-top 1px solid rgb(210,214,220), square corners, padding 12px 0px 0px 0px, text rgb(59,70,80) 14px regular
- text "Harness Hub" (e6): text rgb(13,26,38) 15px bold
- text "Home" (e10): text rgb(59,70,80) 14px regular
- text "Tasks" (e14): text rgb(59,70,80) 14px regular
- text "Reminders" (e19): text rgb(59,70,80) 14px regular
- text "Lists" (e24): text rgb(59,70,80) 14px regular
- text "Agents" (e28): text rgb(59,70,80) 14px regular
- text "Projects" (e33): text rgb(59,70,80) 14px regular
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-selected) = #ecedee

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

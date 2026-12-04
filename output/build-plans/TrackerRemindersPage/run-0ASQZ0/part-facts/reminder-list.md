Contract rows, fixed by the build before you started (design element, kind, example value):
- e57 text "Harbour Mobile"
- e62 text "Renew Apple developer certificate"
- e62 button "Renew Apple developer certificate"
- e66 text "Overdue by 2 days"
- e68 text "Done"
- e68 button "Done: Renew Apple developer certificate"
- e71 text "Snooze"
- e71 button "Snooze: Renew Apple developer certificate"

Look, read from the approved design by script and judged by the shared tester:
- text "Done" (e68): background var(--hx-color-success-soft)
- button "Done: Renew Apple developer certificate" (e68): background var(--hx-color-success-soft)
- icon beside "Harbour Mobile Harbour Mobile" (e58): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>
- icon beside "Renew Apple developer certificate Renew Apple..." (e63): <svg viewBox="0 0 20 20"><path d="M8 5l5 5-5 5"/></svg>
- icon beside "Done Done" (e69): <svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>
- icon beside "Snooze Snooze" (e72): <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/></svg>
- 15px text: "Renew Apple developer certifi..."
- 13px text: "Harbour Mobile", "Overdue by 2 days", "Done", "Snooze"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Done" (e68): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Snooze" (e71): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Overdue by 2 days" (e66): text rgb(161,24,31) 13px bold
- text "Renew Apple developer certificate" (e62): text rgb(13,26,38) 15px bold
- text "Harbour Mobile" (e57): text rgb(59,70,80) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

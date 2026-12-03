Contract rows, fixed by the build before you started (design element, kind, example value):
- e76 text "Work"
- e77 text "7 · 2 due now"
- e80 text "Run the weekly approvals"
- e82 text "Due now"
- e83 text "Atlas · Weekly"
- e94 text "Check the Birch payment balance"
- e96 text "Due now"
- e97 text "Birch · Daily"
- e108 text "Renew the Cedar test build"
- e110 text "Today 18:00"
- e111 text "Cedar"
- e122 text "Review the Delta store listing"
- e124 text "Tomorrow 09:00"
- e125 text "Delta"
- e136 text "Send the Atlas invoice"
- e138 text "Wed 2 Dec"
- e139 text "Atlas · Monthly"
- e150 text "Rotate the Birch signing key"
- e152 text "Fri 4 Dec"
- e153 text "Birch · Due Mon 7 Dec"
- e164 text "Plan the Cedar January release"
- e166 text "Mon 7 Dec"
- e167 text "Cedar"

Look, read from the approved design by script and judged by the shared tester:
- text "Today 18:00" (e110): background var(--hx-color-info-soft)
- text "Tomorrow 09:00" (e124): background var(--hx-color-info-soft)
- one box (e74) around the 23 rows from text "Work" (e76) to text "Cedar" (e167)
- icon beside "Run the weekly approvals Due now Atlas · Weekly" (e86) and 6 more like it: <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>
- icon beside "Run the weekly approvals Due now Atlas · Weekly" (e89) and 6 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>
- 13px text: "Run the weekly approvals", "Check the Birch payment balance", "Renew the Cedar test build", "Review the Delta store listing", "Send the Atlas invoice", "Rotate the Birch signing key" and 1 more
- 11px text: "Today 18:00", "Tomorrow 09:00", "Fri 4 Dec"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the --hx-* token of its role (green: --hx-color-success, red: --hx-color-error, yellow: --hx-color-primary or --hx-color-warning, blue: --hx-color-info). Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

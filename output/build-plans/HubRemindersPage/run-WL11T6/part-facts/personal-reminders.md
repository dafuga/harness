Contract rows, fixed by the build before you started (design element, kind, example value):
- e178 text "Personal"
- e179 text "4"
- e182 text "Call the garage about the service"
- e184 text "Today 17:30"
- e185 text "Car"
- e196 text "Pay the home insurance"
- e198 text "Tomorrow"
- e199 text "Due Thu 3 Dec"
- e210 text "Book the dentist"
- e212 text "Wed 2 Dec"
- e213 text "Health"
- e224 text "Order a birthday present"
- e226 text "Mon 7 Dec"
- e227 text "Family"

Look, read from the approved design by script and judged by the shared tester:
- text "Today 17:30" (e184): background var(--hx-color-info-soft)
- text "Tomorrow" (e198): background var(--hx-color-info-soft)
- one box (e176) around the 14 rows from text "Personal" (e178) to text "Family" (e227)
- icon beside "Call the garage about the service Today 17:30..." (e188) and 3 more like it: <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>
- icon beside "Call the garage about the service Today 17:30..." (e191) and 3 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>
- 13px text: "Call the garage about the ser...", "Pay the home insurance", "Book the dentist", "Order a birthday present"
- 11px text: "Today 17:30", "Car", "Tomorrow"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the --hx-* token of its role (green: --hx-color-success, red: --hx-color-error, yellow: --hx-color-primary or --hx-color-warning, blue: --hx-color-info). Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

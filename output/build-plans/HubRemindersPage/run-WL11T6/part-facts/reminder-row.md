Contract rows, fixed by the build before you started (design element, kind, example value):
- e80 text "Run the weekly approvals"
- e82 text "Due now"
- e83 text "Atlas · Weekly"

Look, read from the approved design by script and judged by the shared tester:
- icon (e86): <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>
- icon (e89): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>
- 13px text: "Run the weekly approvals"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the --hx-* token of its role (green: --hx-color-success, red: --hx-color-error, yellow: --hx-color-primary or --hx-color-warning, blue: --hx-color-info). Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

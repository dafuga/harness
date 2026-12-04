Contract rows, fixed by the build before you started (design element, kind, example value):
- e133 text "Home"
- e138 text "Tasks"
- e143 text "Reminders"
- e148 text "Agents"
- e154 text "More"

Drawn on another artboard than the desktop one: judged at 390x1420, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Home" (e131): <svg viewBox="0 0 24 24"><path d="M4 11l8-6.5 8 6.5V20h-5.5v-5.5h-5V20H4z"/></svg>
- icon beside "Tasks" (e135): <svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>
- icon beside "Reminders" (e140): <svg viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5h4"/></svg>
- icon beside "Agents" (e145): <svg viewBox="0 0 24 24"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4.5V8M9.5 13h.01M14.5 13h.01"/></svg>
- icon beside "More" (e150): <svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>
- 11px text: "Home", "Tasks", "Reminders", "Agents", "More"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e129): 390x76px, background rgb(242,245,250), border-top 1px solid rgb(210,214,220), square corners, padding 6px 8px 14px 8px
- text "More" (e154): text rgb(86,96,106) 11px bold
- text "Tasks" (e138): text rgb(86,96,106) 11px bold
- text "Home" (e133): text rgb(86,96,106) 11px bold
- text "Agents" (e148): text rgb(86,96,106) 11px bold
- text "Reminders" (e143): text rgb(13,26,38) 11px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e52 text "Home"
- e52 link "Home"
- e55 text "Tasks"
- e55 link "Tasks"
- e60 text "Reminders"
- e60 link "Reminders"
- e63 text "Agents"
- e63 link "Agents"
- e69 text "More"
- e69 link "More"

Drawn on another artboard than the desktop one: judged at 390x1120, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Home Home" (e53): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg>
- icon beside "Tasks Tasks" (e56): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="11" rx="1"/><rect x="16" y="4" width="4" height="7" rx="1"/></svg>
- icon beside "Reminders Reminders" (e61): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>
- icon beside "Agents Agents" (e64): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M3 13v2M21 13v2"/><circle cx="9.5" cy="13.5" r="1"/><circle cx="14.5" cy="13.5" r="1"/></svg>
- icon beside "More More" (e70): <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
- 12px text: "Home", "Tasks", "Reminders", "Agents", "More"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e51): 390x69px, background rgb(242,239,227), border-top 1px solid rgb(207,214,224), square corners, padding 6px 4px 10px 4px
- text "Home" (e52): text rgb(51,65,79) 12px bold
- text "Tasks" (e55): text rgb(51,65,79) 12px bold
- text "Agents" (e63): text rgb(51,65,79) 12px bold
- text "More" (e69): text rgb(51,65,79) 12px bold
- text "Reminders" (e60): text rgb(51,65,79) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

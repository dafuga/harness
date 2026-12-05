Contract rows, fixed by the build before you started (design element, kind, example value):
- e3 text "Harness Hub"
- e6 text "Home"
- e9 text "Tasks"
- e14 text "Reminders"
- e18 text "Agents"
- e22 text "Projects"
- e25 text "Scheduled"
- e29 text "Plans"
- e34 text "Settings"

Content slot page-content: 1220x600 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- e4, about 10x11px: painted yellow (hue 44)
- icon beside "Home Home" (e7): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Tasks Tasks" (e10): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Reminders Reminders" (e15): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Agents Agents" (e19): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Projects Projects" (e23): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Scheduled Scheduled" (e26): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Plans Plans" (e30): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M9 13h6M9 17h6"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Settings Settings" (e35): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- 14px text: "Harness Hub"
- 13px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x600px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 20px 12px 20px 12px
- text "Settings" (e34): text rgb(51,65,79) 13px regular
- text "Home" (e6): text rgb(51,65,79) 13px regular
- text "Tasks" (e9): text rgb(51,65,79) 13px regular
- text "Reminders" (e14): text rgb(51,65,79) 13px regular
- text "Agents" (e18): text rgb(51,65,79) 13px regular
- text "Projects" (e22): text rgb(51,65,79) 13px regular
- text "Scheduled" (e25): text rgb(51,65,79) 13px regular
- text "Plans" (e29): text rgb(51,65,79) 13px regular
- text "Harness Hub" (e3): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

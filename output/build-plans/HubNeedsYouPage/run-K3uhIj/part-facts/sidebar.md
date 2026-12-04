Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e12 text "Home"
- e17 text "Tasks"
- e18 text "3"
- e23 text "Reminders"
- e24 text "2"
- e29 text "Agents"
- e33 text "Projects"
- e38 text "Scheduled"
- e43 text "Plans"
- e50 text "Settings"

Content slot page-content: 1220x640 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e18): background var(--hx-color-error-fill)
- text "2" (e24): background var(--hx-color-primary-fill)
- e18, about 20x20px: painted red (hue 357)
- e24, about 20x20px: painted yellow (hue 44)
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 12 12"><rect width="12" height="12" rx="3"/></svg>
- icon beside "Home" (e9): <svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>
- icon beside "Tasks 3" (e14): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/></svg>
- icon beside "Reminders 2" (e20): <svg viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>
- icon beside "Agents" (e26): <svg viewBox="0 0 24 24"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg>
- icon beside "Projects" (e31): <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
- icon beside "Scheduled" (e35): <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>
- icon beside "Plans" (e40): <svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>
- icon beside "Settings" (e46): <svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- 11px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x640px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 18px 12px 18px 12px
- text "3" (e18): 20x20px, background rgb(217,55,63), radius pill, padding 0px 6px 0px 6px, text rgb(255,255,255) 11px bold
- text "2" (e24): 20x20px, background rgb(243,195,59), radius pill, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px bold
- text "Settings" (e50): 195x47px, border-top 1px solid rgb(207,214,224), square corners, padding 12px 0px 0px 0px, text rgb(51,65,79) 14px regular
- text "Home" (e12): 195x34px, background rgb(228,232,237), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 14px bold
- text "Harness Hub" (e6): text rgb(13,26,38) 15px bold
- text "Tasks" (e17): text rgb(51,65,79) 14px regular
- text "Reminders" (e23): text rgb(51,65,79) 14px regular
- text "Agents" (e29): text rgb(51,65,79) 14px regular
- text "Projects" (e33): text rgb(51,65,79) 14px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-error-fill) = #d9373f
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-primary-fill) = #f3c33b

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

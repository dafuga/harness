Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e10 text "Home"
- e15 text "Tasks"
- e16 text "3"
- e21 text "Reminders"
- e22 text "2"
- e27 text "Agents"
- e31 text "Projects"
- e36 text "Scheduled"
- e41 text "Plans"
- e47 text "Settings"

Content slot page-content: 1220x900 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e16): background var(--hx-color-error-fill)
- text "2" (e22): background var(--hx-color-primary-fill)
- e16, about 18x18px: painted red (hue 357)
- e22, about 18x18px: painted yellow (hue 44)
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 16 16"><rect x="0" y="0" width="16" height="16" rx="4"/></svg>
- icon beside "Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>
- icon beside "Tasks 3" (e12): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M6 3v10M10 3v10"/></svg>
- icon beside "Reminders 2" (e18): <svg viewBox="0 0 16 16"><path d="M4 11V7.5a4 4 0 0 1 8 0V11l1 1.5H3z"/><path d="M6.8 14.2a1.3 1.3 0 0 0 2.4 0"/></svg>
- icon beside "Agents" (e24): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 2.5V5M6 8.5h.01M10 8.5h.01M1.5 9v2M14.5 9v2"/></svg>
- icon beside "Projects" (e29): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.7l1.5 1.6h4.8a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled" (e33): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/></svg>
- icon beside "Plans" (e38): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z"/><path d="M6 9h4M6 11.5h4"/></svg>
- icon beside "Settings" (e43): <svg viewBox="0 0 16 16"><path d="M2.5 4.5h11M2.5 11.5h11"/><circle cx="6" cy="4.5" r="1.5"/><circle cx="10.5" cy="11.5" r="1.5"/></svg>
- 14px text: "Harness Hub"
- 13px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- 11px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x900px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners
- text "3" (e16): 18x18px, background rgb(217,55,63), radius pill, padding 0px 5px 0px 5px, text rgb(242,245,250) 11px bold
- text "2" (e22): 18x18px, background rgb(243,195,59), radius pill, padding 0px 5px 0px 5px, text rgb(13,26,38) 11px bold
- text "Tasks" (e15): text rgb(13,26,38) 13px regular
- text "Plans" (e41): text rgb(13,26,38) 13px regular
- text "Home" (e10): text rgb(13,26,38) 13px regular
- text "Agents" (e27): text rgb(13,26,38) 13px regular
- text "Projects" (e31): text rgb(13,26,38) 13px regular
- text "Settings" (e47): text rgb(13,26,38) 13px regular
- text "Scheduled" (e36): text rgb(13,26,38) 13px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d3dae4)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-fill) = #d9373f (board #f2545b)
- text: var(--panel) = #f2f5fa
- background: var(--hx-color-primary-fill) = #f3c33b

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

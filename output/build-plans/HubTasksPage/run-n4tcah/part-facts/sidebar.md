Contract rows, fixed by the build before you started (design element, kind, example value):
- e5 text "Harness Hub"
- e10 text "Home"
- e15 text "Tasks"
- e16 text "3"
- e21 text "Reminders"
- e22 text "2"
- e27 text "Lists"
- e32 text "Agents"
- e36 text "Projects"
- e41 text "Scheduled"
- e46 text "Plans"
- e54 text "Settings"

Content slot page-content: 1220x898 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e16): background var(--hx-color-error)
- text "2" (e22): background var(--hx-color-primary)
- e16, about 20x20px: painted red (hue 355)
- e22, about 20x20px: painted yellow (hue 44)
- icon beside "Home" (e8): <svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>
- icon beside "Tasks 3" (e12): <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 7v8M15 7v5"/></svg>
- icon beside "Reminders 2" (e18): <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>
- icon beside "Lists" (e24): <svg viewBox="0 0 24 24"><path d="M9 6h12M9 12h12M9 18h12"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/></svg>
- icon beside "Agents" (e29): <svg viewBox="0 0 24 24"><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 4v4M9 14h.01M15 14h.01M2 13v4M22 13v4"/></svg>
- icon beside "Projects" (e34): <svg viewBox="0 0 24 24"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
- icon beside "Scheduled" (e38): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>
- icon beside "Plans" (e43): <svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>
- icon beside "Settings" (e49): <svg viewBox="0 0 24 24"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Lists", "Agents", "Projects" and 3 more
- 11px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x898px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners
- text "3" (e16): 20x20px, background rgb(173,67,75), radius pill, padding 0px 5px 0px 5px, text rgb(255,255,255) 11px bold
- text "2" (e22): 20x20px, background rgb(243,195,59), radius pill, padding 0px 5px 0px 5px, text rgb(13,26,38) 11px bold
- text "Lists" (e27): text rgb(59,70,80) 14px regular
- text "Tasks" (e15): text rgb(13,26,38) 14px regular
- text "Plans" (e46): text rgb(59,70,80) 14px regular
- text "Home" (e10): text rgb(59,70,80) 14px regular
- text "Agents" (e32): text rgb(59,70,80) 14px regular
- text "Projects" (e36): text rgb(59,70,80) 14px regular
- text "Settings" (e54): text rgb(59,70,80) 14px regular
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-error) = #ad434b
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-primary-fill) = #f3c33b

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e84 text "Home"
- e91 text "3"
- e92 text "Tasks"
- e98 text "2"
- e99 text "Reminders"
- e108 text "Agents"
- e115 text "More"

Drawn on another artboard than the desktop one: judged at 390x844, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e91): background var(--hx-color-error)
- text "2" (e98): background var(--hx-color-primary-fill)
- e91, about 17x16px: painted red (hue 355)
- e98, about 16x16px: painted yellow (hue 44)
- icon beside "Home" (e81): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.8V20h4.5v-5.5h3V20H18V9.8"/></svg>
- icon beside "3" (e87): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="10" rx="1"/><rect x="16.5" y="4" width="4" height="13" rx="1"/></svg>
- icon beside "2" (e95): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>
- icon beside "More" (e111): <svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>
- 11px text: "Home", "Tasks", "Reminders", "Agents", "More"
- 10px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e78): 390x81px, background rgb(242,239,227), border-top 1px solid rgb(210,214,220), square corners, padding 11px 6px 32px 6px
- text "2" (e98): 16x16px, background rgb(243,195,59), radius pill, padding 0px 4px 0px 4px, text rgb(13,26,38) 10px bold
- text "3" (e91): 16x16px, background rgb(173,67,75), radius pill, padding 0px 4px 0px 4px, text rgb(255,255,255) 10px bold
- text "More" (e115): text rgb(59,70,80) 11px bold
- text "Tasks" (e92): text rgb(59,70,80) 11px bold
- text "Home" (e84): text rgb(13,26,38) 11px bold
- text "Agents" (e108): text rgb(59,70,80) 11px bold
- text "Reminders" (e99): text rgb(59,70,80) 11px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error) = #ad434b
- text: var(--hx-color-primary-contrast) = #ffffff
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-primary-fill) = #f3c33b

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

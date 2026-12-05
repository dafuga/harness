Contract rows, fixed by the build before you started (design element, kind, example value):
- e124 text "Home"
- e130 text "3"
- e131 text "Tasks"
- e136 text "2"
- e137 text "Reminders"
- e142 text "Agents"
- e148 text "More"

Drawn on another artboard than the desktop one: judged at 390x844, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e130): background var(--art-badge-red)
- text "2" (e136): background var(--hx-color-warning-fill)
- e130, about 16x16px: painted red (hue 355)
- icon beside "Home" (e121): <svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7"/><path d="M6 10v10h4v-6h4v6h4V10"/></svg>
- icon beside "3 Tasks" (e126): <svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="3.5" height="14" rx="1"/><rect x="10" y="5" width="3.5" height="9" rx="1"/><rect x="16.5" y="5" width="3.5" height="11" rx="1"/></svg>
- icon beside "2 Reminders" (e133): <svg viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>
- icon beside "Agents" (e139): <svg viewBox="0 0 24 24"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h0.01M15 13h0.01"/></svg>
- icon beside "More" (e144): <svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
- 11px text: "Home", "Tasks", "Reminders", "Agents", "More"
- 10px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e119): 390x81px, background rgb(242,239,227), border-top 1px solid rgb(210,214,220), square corners
- text "3" (e130): 16x16px, background rgb(201,80,90), radius pill, padding 0px 4px 0px 4px, text rgb(255,255,255) 10px bold
- text "2" (e136): 16x16px, background rgb(243,173,65), radius pill, padding 0px 4px 0px 4px, text rgb(42,29,0) 10px bold
- text "Home" (e124): text rgb(51,65,79) 11px bold
- text "Tasks" (e131): text rgb(51,65,79) 11px bold
- text "Reminders" (e137): text rgb(13,26,38) 11px bold
- text "Agents" (e142): text rgb(51,65,79) 11px bold
- text "More" (e148): text rgb(51,65,79) 11px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc (board #d6dbe2)
- text: var(--hx-color-chip-grey-text) = #33414f
- background #c9505a: no theme token has this value
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-warning-fill) = #f3ad41 (board #f2b33d)
- text #2a1d00: no theme token has this value
- text: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

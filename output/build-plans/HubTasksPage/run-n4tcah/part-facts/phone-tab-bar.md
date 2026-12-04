Contract rows, fixed by the build before you started (design element, kind, example value):
- e65 text "Home"
- e68 text "Tasks"
- e74 text "3"
- e75 text "Reminders"
- e79 text "2"
- e80 text "Agents"
- e84 text "More"

Drawn on another artboard than the desktop one: judged at 390x844, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e74): background var(--red)
- text "2" (e79): background var(--gold)
- e74, about 16x16px: painted red (hue 355)
- e79, about 16x16px: painted yellow (hue 44)
- icon beside "Home Home" (e66): <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text)" stroke-width="2"><path d="M4 11l8-7 8 7v9H4z"/></svg>
- icon beside "3" (e70): <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text)" stroke-width="2.4"><rect x="3" y="5" width="4" height="14"/><rect x="10" y="5" width="4" height="10"/><rect x="17" y="5" width="4" height="14"/></svg>
- icon beside "2" (e77): <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text)" stroke-width="2"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>
- icon beside "Agents Agents" (e81): <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text)" stroke-width="2"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg>
- icon beside "More More" (e85): <svg width="20" height="20" viewBox="0 0 24 24" fill="var(--text)"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
- 10px text: "Home", "Tasks", "3", "Reminders", "2", "Agents" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e64): 390x80px, background rgb(242,245,250), border-top 1px solid rgb(210,214,220), square corners
- text "3" (e74): 16x16px, background rgb(173,67,75), radius pill, text rgb(250,252,254) 10px bold
- text "2" (e79): 16x16px, background rgb(243,195,59), radius pill, text rgb(13,26,38) 10px bold
- text "Home" (e65): text rgb(13,26,38) 10px regular
- text "Tasks" (e68): text rgb(13,26,38) 10px bold
- text "Reminders" (e75): text rgb(13,26,38) 10px regular
- text "Agents" (e80): text rgb(13,26,38) 10px regular
- text "More" (e84): text rgb(13,26,38) 10px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error) = #ad434b
- text: var(--hx-color-surface-card) = #fafcfe
- background: var(--hx-color-primary-fill) = #f3c33b

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

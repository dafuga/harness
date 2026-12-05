Contract rows, fixed by the build before you started (design element, kind, example value):
- e61 text "Home"
- e64 text "Tasks"
- e68 text "Reminders"
- e71 text "Agents"
- e75 text "More"

Drawn on another artboard than the desktop one: judged at 390x840, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Home Home" (e62): <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v9H3z"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Tasks Tasks" (e65): <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12l3 3 5-6"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Reminders Reminders" (e69): <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 17V11a6 6 0 0112 0v6l2 2H4z"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Agents Agents" (e72): <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "More More" (e76): <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>; 22x22px; colour var(--hx-color-text) = #0d1a26
- 10px text: "Home", "Tasks", "Reminders", "Agents", "More"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e60): 390x63px, background rgb(242,239,227), border-top 1px solid rgb(210,214,220), square corners, padding 8px 0px 10px 0px
- text "Home" (e61): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height normal
- text "Tasks" (e64): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height normal
- text "Reminders" (e68): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height normal
- text "Agents" (e71): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height normal
- text "More" (e75): text rgb(13,26,38) 10px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

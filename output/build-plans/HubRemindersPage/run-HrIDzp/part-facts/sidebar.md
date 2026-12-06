Contract rows, fixed by the build before you started (design element, kind, example value):
- e2 text "Harness Hub"
- e5 text "Home"
- e8 text "Tasks 3"
- e12 text "3"
- e13 text "Reminders 2"
- e16 text "2"
- e17 text "Agents"
- e21 text "Projects"
- e24 text "Scheduled"
- e28 text "Plans"
- e31 text "Settings"

Content slot page-content: 1220x960 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e12): background var(--hx-color-error-fill)
- text "2" (e16): background var(--hx-color-primary-fill)
- e12, about 18x15px: painted red (hue 357)
- e16, about 18x15px: painted yellow (hue 44)
- icon beside "Home Home" (e6): <svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10H3z"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Tasks Tasks 3" (e9): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Reminders Reminders 2" (e14): <svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Agents Agents" (e18): <svg viewBox="0 0 24 24"><rect x="4" y="9" width="16" height="11" rx="3"/><path d="M12 4v5"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Projects Projects" (e22): <svg viewBox="0 0 24 24"><path d="M3 6h7l2 2h9v11H3z"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Scheduled Scheduled" (e25): <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Plans Plans" (e29): <svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Settings Settings" (e32): <svg viewBox="0 0 24 24"><path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2"/><circle cx="15" cy="16" r="2"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- 13px text: "Harness Hub"
- 12px text: "Home", "Tasks 3", "Reminders 2", "Agents", "Projects", "Scheduled" and 2 more
- 10px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e1): 220x960px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 16px 12px 16px 12px
- text "3" (e12): 18x14px, background rgb(217,55,63), radius pill, text rgb(255,255,255) 10px, font-weight 700, letter-spacing normal, line-height 14px (1.4)
- text "2" (e16): 18x14px, background rgb(243,195,59), radius pill, text rgb(13,26,38) 10px, font-weight 700, letter-spacing normal, line-height 14px (1.4)
- text "Reminders 2" (e13): 195x44px, background rgb(210,214,220), radius 6px, padding 0px 10px 0px 10px, text rgb(13,26,38) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Settings" (e31): text rgb(13,26,38) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Harness Hub" (e2): text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height 18.2px (1.4)
- text "Home" (e5): text rgb(13,26,38) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Tasks 3" (e8): text rgb(13,26,38) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Agents" (e17): text rgb(13,26,38) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Projects" (e21): text rgb(13,26,38) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-fill) = #d9373f
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-border) = #d2d6dc
- background: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e130 text "Home"
- e134 text "Tasks"
- e135 text "4"
- e139 text "Reminders"
- e140 text "3"
- e144 text "Agents"
- e148 text "More"

Drawn on another artboard than the desktop one: judged at 390x844, against artboard-2.html.

Look, read from the approved design by script and judged by the shared tester:
- text "4" (e135): background var(--hx-color-error)
- text "3" (e140): background var(--hx-color-primary-fill)
- e135, about 17x16px: painted red (hue 355)
- e140, about 17x16px: painted yellow (hue 44)
- icon beside "Home" (e128): <svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Tasks 4" (e132): <svg viewBox="0 0 24 24"><path d="M5 5h3v14H5z M10.5 5h3v9h-3z M16 5h3v11h-3z"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Reminders 3" (e137): <svg viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Agents" (e142): <svg viewBox="0 0 24 24"><path d="M12 4v3M6 7h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 12v2M15 12v2"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a
- icon beside "More" (e146): <svg viewBox="0 0 24 24"><path d="M5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z M17 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0z"/></svg>; 20x20px; colour var(--hx-color-text) = #0d1a26
- 10px text: "Home", "Tasks", "4", "Reminders", "3", "Agents" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e126): 390x81px, background rgb(242,245,250), border-top 1px solid rgb(210,214,220), square corners, padding 6px 8px 26px 8px
- text "4" (e135): 16x16px, background rgb(173,67,75), radius pill, padding 0px 4px 0px 4px, text rgb(242,239,227) 10px, font-weight 700, letter-spacing normal, line-height 14px (1.4)
- text "3" (e140): 16x16px, background rgb(243,195,59), radius pill, padding 0px 4px 0px 4px, text rgb(13,26,38) 10px, font-weight 700, letter-spacing normal, line-height 14px (1.4)
- text "More" (e148): text rgb(13,26,38) 10px, font-weight 600, letter-spacing normal, line-height 14px (1.4)
- text "Tasks" (e134): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height 14px (1.4)
- text "Home" (e130): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height 14px (1.4)
- text "Agents" (e144): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height 14px (1.4)
- text "Reminders" (e139): text rgb(86,96,106) 10px, font-weight 600, letter-spacing normal, line-height 14px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-error) = #ad434b
- text: var(--ink) = #f2efe3
- background: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

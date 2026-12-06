Contract rows, fixed by the build before you started (design element, kind, example value):
- e139 button "Home"
- e143 text "Home"
- e144 button "3 Tasks"
- e150 text "3"
- e151 text "Tasks"
- e152 button "2 Reminders"
- e157 text "2"
- e158 text "Reminders"
- e159 button "Agents"
- e164 text "Agents"
- e165 button "More"
- e171 text "More"

Drawn on another artboard than the desktop one: judged at 390x844, against artboard-2.html.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e150): background var(--hx-color-error-fill)
- text "2" (e157): background var(--hx-color-warning-fill)
- e150, about 19x18px: painted red (hue 357)
- icon beside "Home" (e141): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "3" (e146): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "2" (e154): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>; 22x22px; colour var(--hx-color-text) = #0d1a26
- icon beside "Agents" (e161): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01M9 17h6"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- icon beside "More" (e167): <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>; 22x22px; colour var(--hx-color-text-muted) = #56606a
- 11px text: "Home", "3", "Tasks", "2", "Reminders", "Agents" and 1 more
- button "3 Tasks" (e144): its box is drawn 18x18px
- button "2 Reminders" (e152): its box is drawn 18x18px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e138): 390x81px, background rgb(242,239,227), border-top 1px solid rgb(210,214,220), square corners, padding 6px 8px 0px 8px
- text "2" (e157): 18x18px, background rgb(243,173,65), radius pill, padding 0px 5px 0px 5px, text rgb(13,26,38) 11px, font-weight 700, letter-spacing normal, line-height 18px (1.64)
- text "3" (e150): 18x18px, background rgb(217,55,63), radius pill, padding 0px 5px 0px 5px, text rgb(255,255,255) 11px, font-weight 700, letter-spacing normal, line-height 18px (1.64)
- text "More" (e171): text rgb(86,96,106) 11px, font-weight 400, letter-spacing normal, line-height 13.2px (1.2)
- text "Tasks" (e151): text rgb(86,96,106) 11px, font-weight 400, letter-spacing normal, line-height 13.2px (1.2)
- text "Home" (e143): text rgb(86,96,106) 11px, font-weight 400, letter-spacing normal, line-height 13.2px (1.2)
- text "Agents" (e164): text rgb(86,96,106) 11px, font-weight 400, letter-spacing normal, line-height 13.2px (1.2)
- text "Reminders" (e158): text rgb(13,26,38) 11px, font-weight 700, letter-spacing normal, line-height 13.2px (1.2)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-error-fill) = #d9373f
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-warning-fill) = #f3ad41
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

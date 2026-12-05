Contract rows, fixed by the build before you started (design element, kind, example value):
- e66 text "Home"
- e73 text "3"
- e74 text "Tasks"
- e80 text "2"
- e81 text "Reminders"
- e89 text "Agents"
- e96 text "More"

Drawn on another artboard than the desktop one: judged at 390x844, against artboard-1.html.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e73): background var(--hx-color-error-fill)
- text "2" (e80): background var(--hx-color-warning-fill)
- e73, about 16x16px: painted red (hue 1)
- icon beside "Home" (e63): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/></svg>; 22x22px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "3" (e69): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="12" rx="1"/><rect x="17" y="3" width="4" height="15" rx="1"/></svg>; 22x22px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "2" (e77): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>; 22x22px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Agents" (e84): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><path d="M9 13h.01M15 13h.01"/><path d="M2 14h2M20 14h2"/></svg>; 22x22px; colour var(--hx-color-text) = #0d1a26
- icon beside "More" (e92): <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>; 22x22px; colour var(--hx-color-chip-grey-text) = #33414f
- 11px text: "Home", "3", "Tasks", "2", "Reminders", "Agents" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e60): 390x81px, background rgb(242,239,227), square corners
- text "3" (e73): 16x16px, background rgb(217,55,63), radius pill, padding 0px 4px 0px 4px, text rgb(255,255,255) 11px, font-weight 700, letter-spacing normal, line-height 16px (1.45)
- text "2" (e80): 16x16px, background rgb(243,173,65), radius pill, padding 0px 4px 0px 4px, text rgb(13,26,38) 11px, font-weight 700, letter-spacing normal, line-height 16px (1.45)
- text "Home" (e66): text rgb(51,65,79) 11px, font-weight 700, letter-spacing normal, line-height 14px (1.27)
- text "Tasks" (e74): text rgb(51,65,79) 11px, font-weight 700, letter-spacing normal, line-height 14px (1.27)
- text "Reminders" (e81): text rgb(51,65,79) 11px, font-weight 700, letter-spacing normal, line-height 14px (1.27)
- text "Agents" (e89): text rgb(13,26,38) 11px, font-weight 700, letter-spacing normal, line-height 14px (1.27)
- text "More" (e96): text rgb(51,65,79) 11px, font-weight 700, letter-spacing normal, line-height 14px (1.27)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-error-fill) = #d9373f (board #c8423f)
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-warning-fill) = #f3ad41 (board #f3b53d)
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

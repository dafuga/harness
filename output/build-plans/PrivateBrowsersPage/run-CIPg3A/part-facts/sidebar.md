Contract rows, fixed by the build before you started (design element, kind, example value):
- e6 text "Harness Hub"
- e11 text "Home"
- e17 text "Tasks"
- e18 text "3"
- e23 text "Reminders"
- e24 text "2"
- e29 text "Agents"
- e33 text "Projects"
- e38 text "Scheduled"
- e43 text "Plans"
- e50 text "Settings"

Content slot page-content: 1220x760 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "2" (e24): background var(--hx-color-primary-fill)
- e18, about 20x21px: painted red (hue 357)
- e24, about 20x21px: painted yellow (hue 44)
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 14 14"><rect width="14" height="14" rx="4"/></svg>; 14x14px; colour var(--hx-color-primary-fill) = #f3c33b
- icon beside "Home" (e9): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Tasks 3" (e13): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="3" height="10" rx=".6"/><rect x="6.5" y="3" width="3" height="6.5" rx=".6"/><rect x="10.5" y="3" width="3" height="8" rx=".6"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Reminders 2" (e20): <svg viewBox="0 0 16 16"><path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z"/><path d="M6.5 14h3"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Agents" (e26): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Projects" (e31): <svg viewBox="0 0 16 16"><path d="M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Scheduled" (e35): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v3M10.5 2v3"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Plans" (e40): <svg viewBox="0 0 16 16"><path d="M4 2.5h5.2L12.5 5.8v7.7H4z"/><path d="M6.5 8.5h3.5M6.5 11h3.5"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Settings" (e46): <svg viewBox="0 0 16 16"><path d="M2.5 5h11M2.5 11h11"/><circle cx="6" cy="5" r="1.6"/><circle cx="10.5" cy="11" r="1.6"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- 11px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x760px, background rgb(242,245,250), border-right 1px solid rgb(207,214,224), square corners, padding 18px 12px 20px 12px
- text "3" (e18): 20x20px, background rgb(217,55,63), radius pill, padding 0px 6px 0px 6px, text rgb(255,255,255) 11px, font-weight 600, letter-spacing normal, line-height 11px (1)
- text "2" (e24): 20x20px, background rgb(243,195,59), radius pill, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px, font-weight 600, letter-spacing normal, line-height 11px (1)
- text "Plans" (e43): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- text "Tasks" (e17): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- text "Home" (e11): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- text "Agents" (e29): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- text "Projects" (e33): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- text "Settings" (e50): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- text "Reminders" (e23): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 19.6px (1.4)
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-fill) = #d9373f
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

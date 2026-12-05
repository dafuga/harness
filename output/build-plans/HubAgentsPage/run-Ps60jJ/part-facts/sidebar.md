Contract rows, fixed by the build before you started (design element, kind, example value):
- e4 text "Harness Hub"
- e9 text "Home"
- e14 text "Tasks"
- e15 text "3"
- e20 text "Reminders"
- e21 text "2"
- e26 text "Agents"
- e30 text "Projects"
- e35 text "Scheduled"
- e40 text "Plans"
- e46 text "Settings"

Content slot page-content: 1220x900 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "3" (e15): background var(--hx-color-error-fill)
- text "2" (e21): background var(--hx-color-primary-fill)
- e15, about 19x20px: painted red (hue 356)
- e21, about 19x20px: painted yellow (hue 44)
- icon beside "Home" (e7): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5h-3.5V9.5h-3v4h-3.5a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Tasks 3" (e11): <svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M5.5 5v6M8 5v6M10.5 5v4"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Reminders 2" (e17): <svg viewBox="0 0 16 16"><path d="M4 11V7.5a4 4 0 0 1 8 0V11l1 1.5H3z"/><path d="M6.5 14.2a1.6 1.6 0 0 0 3 0"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Agents" (e23): <svg viewBox="0 0 16 16"><rect x="3" y="5.5" width="10" height="7.5" rx="2"/><path d="M8 3v2.5M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Projects" (e28): <svg viewBox="0 0 16 16"><path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Scheduled" (e32): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Plans" (e37): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3V13a.5.5 0 0 1-.5.5h-7A.5.5 0 0 1 4 13z"/><path d="M6 8.5h4M6 11h4"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Settings" (e42): <svg viewBox="0 0 16 16"><path d="M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6"/><circle cx="10" cy="5" r="1.5"/><circle cx="6" cy="11" r="1.5"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Agents", "Projects", "Scheduled" and 2 more
- 11px text: "3", "2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e1): 220x900px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners
- text "3" (e15): 19x19px, background rgb(217,55,63), radius pill, padding 0px 5px 0px 5px, text rgb(255,255,255) 11px, font-weight 600, letter-spacing normal, line-height 11px (1)
- text "2" (e21): 19x19px, background rgb(243,195,59), radius pill, padding 0px 5px 0px 5px, text rgb(13,26,38) 11px, font-weight 600, letter-spacing normal, line-height 11px (1)
- text "Agents" (e26): 194x42px, background rgb(236,237,238), radius 8px, padding 0px 12px 0px 14px, text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 18.2px (1.3)
- text "Harness Hub" (e4): text rgb(13,26,38) 15px, font-weight 700, letter-spacing -0.01em (-0.15px), line-height 19px (1.27)
- text "Tasks" (e14): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 18.2px (1.3)
- text "Reminders" (e20): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 18.2px (1.3)
- text "Home" (e9): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 18.2px (1.3)
- text "Projects" (e30): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 18.2px (1.3)
- text "Scheduled" (e35): text rgb(13,26,38) 14px, font-weight 500, letter-spacing normal, line-height 18.2px (1.3)
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc (board #d5dbe3)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-fill) = #d9373f (board #ad1f28)
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-primary-fill) = #f3c33b
- background: var(--hx-color-selected) = #ecedee
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

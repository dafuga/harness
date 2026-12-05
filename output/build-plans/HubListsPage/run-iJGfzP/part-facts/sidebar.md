Contract rows, fixed by the build before you started (design element, kind, example value):
- e5 text "Harness Hub"
- e10 text "Home"
- e14 text "Tasks"
- e15 text "4"
- e19 text "Reminders"
- e20 text "3"
- e24 text "Lists"
- e28 text "Agents"
- e32 text "Projects"
- e36 text "Scheduled"
- e40 text "Plans"
- e46 text "Settings"

Content slot page-content: 1220x900 px at 220,0 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "4" (e15): background var(--hx-color-error)
- text "3" (e20): background var(--hx-color-primary-fill)
- e4, about 20x21px: painted yellow (hue 44)
- e15, about 20x20px: painted red (hue 355)
- icon beside "Home" (e8): <svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Tasks 4" (e12): <svg viewBox="0 0 24 24"><path d="M5 5h3v14H5z M10.5 5h3v9h-3z M16 5h3v11h-3z"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Reminders 3" (e17): <svg viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Lists" (e22): <svg viewBox="0 0 24 24"><path d="M4 6l1.5 1.5L8 5M11.5 6.5H20M4 12l1.5 1.5L8 11M11.5 12.5H20M4 18l1.5 1.5L8 17M11.5 18.5H20"/></svg>; 20x20px; colour var(--hx-color-text) = #0d1a26
- icon beside "Agents" (e26): <svg viewBox="0 0 24 24"><path d="M12 4v3M6 7h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 12v2M15 12v2"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Projects" (e30): <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Scheduled" (e34): <svg viewBox="0 0 24 24"><path d="M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 4v4M16 4v4"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Plans" (e38): <svg viewBox="0 0 24 24"><path d="M7 4h8l4 4v12H7zM15 4v4h4M10 12h6M10 16h6"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Settings" (e44): <svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4"/></svg>; 20x20px; colour var(--hx-color-text-supporting) = #3b4650
- 15px text: "Harness Hub"
- 14px text: "Home", "Tasks", "Reminders", "Lists", "Agents", "Projects" and 3 more
- 11px text: "4", "3"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e2): 220x900px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 16px 12px 16px 12px
- text "4" (e15): 20x20px, background rgb(173,67,75), radius pill, padding 0px 6px 0px 6px, text rgb(242,239,227) 11px, font-weight 700, letter-spacing normal, line-height 15.4px (1.4)
- text "3" (e20): 20x20px, background rgb(243,195,59), radius pill, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px, font-weight 700, letter-spacing normal, line-height 15.4px (1.4)
- text "Lists" (e24): 195x44px, background rgb(236,237,238), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Plans" (e40): text rgb(59,70,80) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Home" (e10): text rgb(59,70,80) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Tasks" (e14): text rgb(59,70,80) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Agents" (e28): text rgb(59,70,80) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Projects" (e32): text rgb(59,70,80) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Settings" (e46): text rgb(59,70,80) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-error) = #ad434b
- text: var(--ink) = #f2efe3
- background: var(--hx-color-primary-fill) = #f3c33b
- background: var(--hx-color-selected) = #ecedee
- icon: var(--hx-color-text-supporting) = #3b4650
- icon: var(--hx-color-text) = #0d1a26

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

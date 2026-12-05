Contract rows, fixed by the build before you started (design element, kind, example value):
- e49 text "Lists"
- e62 text "Laptop overloaded"
- e66 text "4 need you"
- e70 text "3 reminders due"

Look, read from the approved design by script and judged by the shared tester:
- text "Laptop overloaded" (e62): background var(--hx-color-warning-soft)
- text "4 need you" (e66): background var(--hx-color-error-soft)
- text "3 reminders due" (e70): background var(--hx-color-primary-soft)
- e65, about 9x9px: painted red (hue 355)
- icon beside "Laptop overloaded" (e60): <svg viewBox="0 0 24 24"><path d="M4 5h16v11H4zM9 20h6M12 16v4"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "3 reminders due" (e68): <svg viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 18px text: "Lists"
- 12px text: "Laptop overloaded", "4 need you", "3 reminders due"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "3 reminders due" (e70): 147x44px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius pill, padding 0px 14px 0px 14px, text rgb(13,26,38) 12px, font-weight 650, letter-spacing normal, line-height 16.8px (1.4)
- text "Laptop overloaded" (e62): 161x44px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 0px 14px 0px 14px, text rgb(13,26,38) 12px, font-weight 650, letter-spacing normal, line-height 16.8px (1.4)
- text "4 need you" (e66): 109x44px, background rgb(253,234,235), border 1px solid rgb(222,180,183), radius pill, padding 0px 14px 0px 14px, text rgb(13,26,38) 12px, font-weight 650, letter-spacing normal, line-height 16.8px (1.4)
- text "Lists" (e49): text rgb(13,26,38) 18px, font-weight 700, letter-spacing normal, line-height 25.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-warning-soft) = #fdf3e4
- border: var(--hx-color-warning-line) = #fadeb3
- background: var(--hx-color-error-soft) = #fdeaeb
- border: var(--hx-color-error-line) = #deb4b7
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-primary-line) = #beb8a1
- background: var(--hx-color-error) = #ad434b
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Lists" (p1) at 16,17, 42x20px: 18px, font-weight 700, letter-spacing normal, line-height 25.2px (1.4)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "4 need you" (e66)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

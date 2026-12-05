Contract rows, fixed by the build before you started (design element, kind, example value):
- e51 text "Laptop overloaded"
- e55 text "3 need you"
- e57 text "2 reminders due"
- e61 text "1 login needed"

Look, read from the approved design by script and judged by the shared tester:
- text "Laptop overloaded" (e51): background var(--hx-color-primary-soft)
- text "3 need you" (e55): background var(--hx-color-chip-need)
- text "2 reminders due" (e57): background var(--hx-color-primary-soft)
- text "1 login needed" (e61): background var(--hx-color-surface-raised)
- e56, about 7x6px: painted red (hue 356)
- icon beside "Laptop overloaded Laptop overloaded" (e52): <svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="8" rx="1"/><path d="M6 14h4M8 11v3"/></svg>; 13x13px; colour var(--hx-color-text) = #0d1a26
- icon beside "2 reminders due 2 reminders due" (e58): <svg viewBox="0 0 16 16"><path d="M4 11V7.5a4 4 0 0 1 8 0V11l1 1.5H3z"/><path d="M6.5 14.2a1.6 1.6 0 0 0 3 0"/></svg>; 13x13px; colour var(--hx-color-text) = #0d1a26
- icon beside "1 login needed 1 login needed" (e62): <svg viewBox="0 0 16 16"><path d="M9 3h3.5a.5.5 0 0 1 .5.5v9a.5.5 0 0 1-.5.5H9"/><path d="M2.5 8h7M7 5.5 9.5 8 7 10.5"/></svg>; 13x13px; colour var(--hx-color-text) = #0d1a26
- 12px text: "Laptop overloaded", "3 need you", "2 reminders due", "1 login needed"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "3 need you" (e55): 105x34px, background rgb(243,221,225), border 1px solid rgb(222,180,183), radius pill, padding 0px 13px 0px 13px, text rgb(13,26,38) 12px, font-weight 500, letter-spacing normal, line-height 15.6px (1.3)
- text "1 login needed" (e61): 132x34px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 13px 0px 13px, text rgb(13,26,38) 12px, font-weight 500, letter-spacing normal, line-height 15.6px (1.3)
- text "2 reminders due" (e57): 142x34px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius pill, padding 0px 13px 0px 13px, text rgb(13,26,38) 12px, font-weight 500, letter-spacing normal, line-height 15.6px (1.3)
- text "Laptop overloaded" (e51): 156x34px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius pill, padding 0px 13px 0px 13px, text rgb(13,26,38) 12px, font-weight 500, letter-spacing normal, line-height 15.6px (1.3)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-warning-line) = #fadeb3 (board #fae4a7)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-need) = #f3dde1 (board #f3dfe1)
- border: var(--hx-color-error-line) = #deb4b7 (board #dea5a9)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #dfe8f1)
- border: var(--hx-color-info-line) = #b6c8db (board #a4bdd6)
- background: var(--hx-color-error-fill) = #d9373f (board #ad1f28)
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Laptop overloaded" (e51)
- text "3 need you" (e55)
- text "2 reminders due" (e57)
- text "1 login needed" (e61)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

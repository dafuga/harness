Contract rows, fixed by the build before you started (design element, kind, example value):
- e265 text "Approve Sat 09:00"
- e265 button "Approve Sat 09:00"
- e266 text "Not yet"
- e266 button "Not yet"

Look, read from the approved design by script and judged by the shared tester:
- text "Approve Sat 09:00" (e265): background var(--hx-color-primary)
- button "Approve Sat 09:00" (e265): background var(--hx-color-primary), filled yellow (hue 42)
- 13px text: "Approve Sat 09:00", "Not yet"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Not yet" (e266): 80x36px, background rgb(241,238,222), border 1px solid rgb(207,214,224), radius 9px, padding 0px 16px 0px 16px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Approve Sat 09:00" (e265): 153x36px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 9px, padding 0px 16px 0px 16px, text rgb(255,255,255) 13px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Approve Sat 09:00" (p42) at 38,1539, 130x17px: 14px, font-weight 700, letter-spacing normal, line-height 20px (1.43)
- text "Not yet" (p43) at 261,1539, 50x17px: 14px, font-weight 700, letter-spacing normal, line-height 20px (1.43)
- button "Approve Sat 09:00" (p42) at 16,1526, 174x44px
- button "Not yet" (p43) at 198,1526, 176x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

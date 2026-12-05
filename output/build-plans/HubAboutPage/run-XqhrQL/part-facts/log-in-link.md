Contract rows, fixed by the build before you started (design element, kind, example value):
- e61 text "Log in"
- e61 link "Log in"
- e69 text "Log in"
- e69 link "Log in"
- e140 text "Log in"
- e140 link "Log in"

Look, read from the approved design by script and judged by the shared tester:
- text "Log in" (e61): background var(--hx-color-primary-fill)
- link "Log in" (e61): background var(--hx-color-primary-fill), filled yellow (hue 44)
- text "Log in" (e69): background var(--hx-color-primary-fill)
- link "Log in" (e69): background var(--hx-color-primary-fill), filled yellow (hue 44)
- 14px text: "Log in"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Log in" (e61): 75x36px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 6px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 21px (1.5)
- text "Log in" (e69): 75x36px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 6px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 21px (1.5)
- text "Log in" (e140): 75x36px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 6px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 21px (1.5)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

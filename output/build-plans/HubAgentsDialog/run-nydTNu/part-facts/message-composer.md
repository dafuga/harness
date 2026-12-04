Contract rows, fixed by the build before you started (design element, kind, example value):
- e270 text "Chief of Staff"
- e271 textbox "Message Chief of Staff..."
- e272 button "Send"

Look, read from the approved design by script and judged by the shared tester:
- button "Send" (e272): background var(--hx-color-primary), filled yellow (hue 42)
- one box (e268) around the 3 rows from text "Chief of Staff" (e270) to button "Send" (e272)
- icon beside "Chief of Staff" (e273): <svg viewBox="0 0 16 16" width="16" height="16"><path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>; 16x16px; colour var(--hx-color-primary-contrast) = #ffffff
- 12px text: "Chief of Staff"
- button "Send" (e272): its box is drawn 36x36px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e267): 758x83px, background rgb(242,245,250), border-top 1px solid rgb(207,214,224), square corners, padding 14px 24px 18px 24px
- button "Send" (e272): 36x36px, background rgb(117,82,0), radius 9px
- text "Chief of Staff" (e270): 101x27px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius pill, padding 5px 10px 5px 10px, text rgb(13,26,38) 12px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-gold) = #755200
- icon: var(--hx-color-primary-contrast) = #ffffff

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Message Chief of Staff..." (p45) at 28,1630, 282x42px
- textbox "Message Chief of Staff..." (p45) at 28,1630, 282x42px
- button "Send" (p58) at 319,1629, 44x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e207 textbox "Type the code shown on the new device Type the code shown on the new device"
- e208 text "Only approve if you just signed in on that device."

Look, read from the approved design by script and judged by the shared tester:
- text "Only approve if you just signed in on that de..." (e208): background var(--hx-color-primary-soft)
- one box (e206) around the 2 rows from textbox "Type the code shown on the new device Type th..." (e207) to text "Only approve if you just signed in on that de..." (e208)
- 13px text: "Only approve if you just sign..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e206): 550x104px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 14px 16px 14px 16px
- text "Only approve if you just signed in on that de..." (e208): 550x104px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 14px 16px 14px 16px, text rgb(86,96,106) 13px regular
- textbox "Type the code shown on the new device Type th..." (e207): 516x46px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x780: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Type the code shown on the new device" (p10) at 31,372, 273x17px
- text "Only approve if you just signed in on that de..." (p11) at 31,460, 294x16px
- textbox "Type the code shown on the new device" (p15) at 32,400, 326x50px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- textbox "Type the code shown on the new device Type th..." (e207)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e86 text "Required verification code"
- e87 textbox "One-time code"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "Required verification code"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- textbox "One-time code" (e87): 630x44px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 8px, padding 0px 12px 0px 12px
- text "Required verification code" (e86): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Required verification code" (p31) at 33,877, 192x18px
- text "One-time code" (p32) at 33,907, 94x16px
- textbox "One-time code" (p38) at 34,931, 322x46px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

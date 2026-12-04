Contract rows, fixed by the build before you started (design element, kind, example value):
- e87 text "Movement and collision"
- e87 textbox "Movement and collision"
- e94 text "Move independently from the view. Collect the key before passing the door."
- e94 textbox "Move independently from the view. Collect the key before passing the door."

Look, read from the approved design by script and judged by the shared tester:
- 15px text: "Movement and collision"
- 13px text: "Move independently from the v..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Movement and collision" (e87): 460x38px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px, padding 0px 12px 0px 12px, text rgb(13,26,38) 15px bold
- text "Move independently from the view. Collect the..." (e94): 1114x60px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px, padding 10px 12px 10px 12px, text rgb(51,65,79) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f

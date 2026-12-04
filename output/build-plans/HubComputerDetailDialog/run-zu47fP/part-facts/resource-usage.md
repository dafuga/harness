Contract rows, fixed by the build before you started (design element, kind, example value):
- e207 text "RAM"
- e208 text "{free} GB free of {total} GB"
- e210 text "CPU · 1 minute"
- e211 text "{load} load / {cores} · {free} estimated free cores"
- e213 text "Startup disk"
- e214 text "{free} GB free"

Look, read from the approved design by script and judged by the shared tester:
- one box (e205) around the 6 rows from text "RAM" (e207) to text "{free} GB free" (e214)
- 14px text: "RAM", "{free} GB free of {total} GB", "CPU · 1 minute", "{load} load / {cores} · {free...", "Startup disk", "{free} GB free"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e205): 586x173px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 14px 16px 14px 16px
- text "RAM" (e207): text rgb(86,96,106) 14px bold
- text "Startup disk" (e213): text rgb(86,96,106) 14px bold
- text "{free} GB free" (e214): text rgb(26,35,48) 14px regular
- text "CPU · 1 minute" (e210): text rgb(86,96,106) 14px bold
- text "{free} GB free of {total} GB" (e208): text rgb(26,35,48) 14px regular
- text "{load} load / {cores} · {free} estimated free..." (e211): text rgb(26,35,48) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1000: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "RAM" (p6) at 31,281, 28x15px
- text "{free} GB free of {total} GB" (p7) at 31,301, 179x17px
- text "CPU · 1 minute" (p8) at 31,343, 88x15px
- text "{load} load / {cores} · {free} estimated free..." (p9) at 31,363, 326x17px
- text "Startup disk" (p10) at 31,404, 74x15px
- text "{free} GB free" (p11) at 31,424, 92x17px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

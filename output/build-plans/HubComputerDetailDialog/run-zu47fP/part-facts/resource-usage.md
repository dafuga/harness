Contract rows, fixed by the build before you started (design element, kind, example value):
- e207 text "RAM"
- e208 text "{free} GB free of {total} GB"
- e210 text "CPU · 1 minute"
- e211 text "{load} load / {cores} · {free} estimated free cores"
- e213 text "Startup disk"
- e214 text "{free} GB free"

Look, read from the approved design by script and judged by the shared tester:
- one box (e205) around the 6 rows from text "RAM" (e207) to text "{free} GB free" (e214)
- a band (e209) behind the 2 rows from text "CPU · 1 minute" (e210) to text "{load} load / {cores} · {free} estimated free..." (e211): 552x41px, border-top 1px solid rgb(201,196,172), square corners, padding 10px 0px 10px 0px, no background of its own (rgb(241,238,222) behind it)
- a band (e212) behind the 2 rows from text "Startup disk" (e213) to text "{free} GB free" (e214): 552x41px, border-top 1px solid rgb(201,196,172), square corners, padding 10px 0px 10px 0px, no background of its own (rgb(241,238,222) behind it)
- 14px text: "RAM", "{free} GB free of {total} GB", "CPU · 1 minute", "{load} load / {cores} · {free...", "Startup disk", "{free} GB free"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone.

Style, read from the approved design by script and judged by the shared tester:
- this part (e205): 586x173px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 14px 16px 14px 16px
- text "RAM" (e207): text rgb(86,96,106) 14px, font-weight 600, letter-spacing normal, line-height 20.3px (1.45)
- text "Startup disk" (e213): text rgb(86,96,106) 14px, font-weight 600, letter-spacing normal, line-height 20.3px (1.45)
- text "{free} GB free" (e214): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
- text "CPU · 1 minute" (e210): text rgb(86,96,106) 14px, font-weight 600, letter-spacing normal, line-height 20.3px (1.45)
- text "{free} GB free of {total} GB" (e208): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
- text "{load} load / {cores} · {free} estimated free..." (e211): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1000: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "RAM" (p6) at 31,281, 28x15px: 12px, font-weight 700, letter-spacing normal, line-height 16.8px (1.4)
- text "{free} GB free of {total} GB" (p7) at 31,301, 179x17px: 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "CPU · 1 minute" (p8) at 31,343, 88x15px: 12px, font-weight 700, letter-spacing normal, line-height 16.8px (1.4)
- text "{load} load / {cores} · {free} estimated free..." (p9) at 31,363, 326x17px: 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Startup disk" (p10) at 31,404, 74x15px: 12px, font-weight 700, letter-spacing normal, line-height 16.8px (1.4)
- text "{free} GB free" (p11) at 31,424, 92x17px: 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

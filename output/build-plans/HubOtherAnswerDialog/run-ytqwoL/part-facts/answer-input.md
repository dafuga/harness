Contract rows, fixed by the build before you started (design element, kind, example value):
- e197 text "Your answer"
- e198 textbox "Write your answer…", placeholder "Write your answer…"

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Your answer"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- textbox "Write your answer…" (e198): 471x280px, background rgb(250,252,254), border 1px solid rgb(226,194,98), radius 10px, padding 12px 14px 12px 14px, placeholder rgb(86,96,106), ring 3px rgb(233,227,214), no outline
- text "Your answer" (e197): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour. A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-primary-line-strong) = #e2c262
- placeholder: var(--hx-color-text-muted) = #56606a (board #6f7683)
- ring: color-mix(in srgb, var(--hx-gold) 16%, transparent)

The design draws textbox "Write your answer…" (e198) with the focus in it: what it shows only while focused (a ring, another border) belongs under :focus, and the tester focuses the field before it reads and pictures it. The browser's own focus outline is read and pictured too: write `outline: none` on the focused field unless the style above names an outline.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Your answer" (p3) at 20,135, 83x17px: 14px, font-weight 600, letter-spacing normal, line-height 20px (1.43)
- text "Write your answer…" (p6) at 20,162, 350x350px
- textbox "Your answer" (p8) at 20,162, 350x350px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

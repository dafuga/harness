Contract rows, fixed by the build before you started (design element, kind, example value):
- e195 text "The agent's question"
- e197 text "Your answer"
- e198 textbox "Write your answer…", placeholder "Write your answer…"
- e200 text "Cancel"
- e200 button "Cancel"
- e201 text "Send answer"
- e201 button "Send answer"
- e192 text "Other answer"

Look, read from the approved design by script and judged by the shared tester:
- text "The agent's question" (e195): background var(--hx-color-primary-soft)
- text "Send answer" (e201): background var(--hx-color-primary)
- button "Send answer" (e201): background var(--hx-color-primary), filled yellow (hue 42)
- one box (e190) around the 6 rows from text "Other answer" (e192) to button "Send answer" (e201): 520x960px, background rgb(242,245,250), border-left 1px solid rgb(201,196,172), square corners
- a band (e199) behind the 2 rows from text "Cancel" (e200) to button "Send answer" (e201): 519x73px, background rgb(242,245,250), border-top 1px solid rgb(201,196,172), square corners, padding 16px 24px 16px 24px
- 20px text: "Other answer"
- 16px text: "The agent's question"
- 14px text: "Your answer", "Cancel", "Send answer"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Cancel" (e200): 84x40px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 18px 0px 18px, text rgb(26,35,48) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Send answer" (e201): 125x40px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 18px 0px 18px, text rgb(255,255,255) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "The agent's question" (e195): 471x58px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 12px, padding 16px 18px 16px 18px, text rgb(26,35,48) 16px, font-weight 500, letter-spacing normal, line-height 24px (1.5)
- textbox "Write your answer…" (e198): 471x280px, background rgb(250,252,254), border 1px solid rgb(226,194,98), radius 10px, padding 12px 14px 12px 14px, placeholder rgb(86,96,106), ring 3px rgb(233,227,214), no outline
- text "Your answer" (e197): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Other answer" (e192): text rgb(26,35,48) 20px, font-weight 650, letter-spacing normal, line-height 26px (1.3)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour. A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-primary-line-strong) = #e2c262
- placeholder: var(--hx-color-text-muted) = #56606a (board #6f7683)
- ring: color-mix(in srgb, var(--hx-gold) 16%, transparent)
- border: var(--hx-color-surface-card-line) = #cfd6e0
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)

The design draws textbox "Write your answer…" (e198) with the focus in it: what it shows only while focused (a ring, another border) belongs under :focus, and the tester focuses the field before it reads and pictures it. The browser's own focus outline is read and pictured too: write `outline: none` on the focused field unless the style above names an outline.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Other answer" (p1) at 20,29, 127x23px: 20px, font-weight 700, letter-spacing normal, line-height 26px (1.3)
- text "The agent's question" (p2) at 37,83, 144x18px: 15px, font-weight 400, letter-spacing normal, line-height 22px (1.47)
- text "Your answer" (p3) at 20,135, 83x17px: 14px, font-weight 600, letter-spacing normal, line-height 20px (1.43)
- text "Cancel" (p4) at 78,543, 53x18px: 16px, font-weight 600, letter-spacing normal, line-height 22px (1.38)
- text "Send answer" (p5) at 237,543, 97x18px: 16px, font-weight 600, letter-spacing normal, line-height 22px (1.38)
- text "Write your answer…" (p6) at 20,162, 350x350px
- dialog "Other answer" (p1) at 0,0, 390x600px
- textbox "Your answer" (p8) at 20,162, 350x350px
- button "Cancel" (p4) at 20,528, 169x48px
- button "Send answer" (p5) at 201,528, 169x48px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Agent question: p2
- Answer input: p3, p6, p8
- Dialog actions: p4, p5
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

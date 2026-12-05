Contract rows, fixed by the build before you started (design element, kind, example value):
- e216 text "Running sessions"
- e218 text "{session title}"
- e218 link "{session title}"
- e219 text "From {origin}"
- e220 text "{count} without listed details"

Look, read from the approved design by script and judged by the shared tester:
- text "From {origin}" (e219): background var(--hx-color-chip-run)
- one box (e215) around the 4 rows from text "Running sessions" (e216) to text "{count} without listed details" (e220)
- one box (e217) around the 2 rows from text "{session title}" (e218) to text "From {origin}" (e219): 552x43px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px
- 15px text: "Running sessions"
- 14px text: "{session title}", "{count} without listed details"
- 12px text: "From {origin}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e215): 586x135px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 14px 16px 14px 16px
- text "From {origin}" (e219): 93x21px, background rgb(212,238,226), radius pill, padding 2px 8px 2px 8px, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 17.4px (1.45)
- text "{session title}" (e218): text rgb(27,90,153) 14px, font-weight 600, letter-spacing normal, line-height 20.3px (1.45)
- text "{count} without listed details" (e220): text rgb(86,96,106) 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
- text "Running sessions" (e216): text rgb(26,35,48) 15px, font-weight 700, letter-spacing normal, line-height 21.8px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1000: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Running sessions" (p12) at 31,495, 136x18px: 16px, font-weight 700, letter-spacing normal, line-height 22.4px (1.4)
- text "{session title}" (p13) at 31,538, 92x17px: 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "From {origin}" (p14) at 141,539, 77x15px: 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "{count} without listed details" (p17) at 31,634, 184x17px: 14px, font-weight 400, letter-spacing normal, line-height 19.6px (1.4)
- button "{session title}" (p13) at 31,537, 92x20px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

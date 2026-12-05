Contract rows, fixed by the build before you started (design element, kind, example value):
- e205 text "Chief of Staff"
- e206 text "Needs you"
- e207 text "Asks: approve the Nudge production window, S..."
- e208 text "primary Mac · Opus 5.5 · 4m"

Look, read from the approved design by script and judged by the shared tester:
- one box (e203) around the 4 rows from text "Chief of Staff" (e205) to text "primary Mac · Opus 5.5 · 4m" (e208)
- 14px text: "Chief of Staff"
- 13px text: "Asks: approve the Nudge produ..."
- 12px text: "primary Mac · Opus 5.5 · 4m"
- 11px text: "Needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e203): 339x86px, background rgb(228,232,237), radius 10px, padding 11px 12px 11px 12px
- text "Needs you" (e206): 76x21px, background rgb(243,221,225), radius pill, padding 3px 9px 3px 9px, text rgb(42,26,32) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Chief of Staff" (e205): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "primary Mac · Opus 5.5 · 4m" (e208): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Asks: approve the Nudge production window, S..." (e207): text rgb(51,65,79) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-need) = #f3dde1
- text: var(--hx-color-chip-need-text) = #2a1a20
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

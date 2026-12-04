Contract rows, fixed by the build before you started (design element, kind, example value):
- e12 text "Computers"
- e18 text "Primary Mac"
- e19 text "Healthy"
- e22 text "4 sessions · 62% load"
- e27 text "MacBook 2"
- e28 text "High load"
- e31 text "3 sessions · 91% load"
- e36 text "Box"
- e37 text "Offline"
- e40 text "Last seen 16:40"

Look, read from the approved design by script and judged by the shared tester:
- e30, about 178x6px: painted orange (hue 36)
- e21, about 177x6px: painted blue (hue 211)
- e17, about 8x8px: painted green (hue 163)
- one box (e11) around the 10 rows from text "Computers" (e12) to text "Last seen 16:40" (e40)
- 14px text: "Primary Mac", "MacBook 2", "Box"
- 12px text: "Healthy", "4 sessions · 62% load", "High load", "3 sessions · 91% load", "Offline", "Last seen 16:40"
- 11px text: "Computers"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e11): 604x108px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 14px 16px 14px 16px
- text "Box" (e36): text rgb(13,26,38) 14px bold
- text "Offline" (e37): text rgb(173,67,75) 12px bold
- text "Healthy" (e19): text rgb(12,102,69) 12px bold
- text "High load" (e28): text rgb(243,173,65) 12px bold
- text "MacBook 2" (e27): text rgb(13,26,38) 14px bold
- text "Primary Mac" (e18): text rgb(13,26,38) 14px bold
- text "4 sessions · 62% load" (e22): text rgb(86,96,106) 12px regular
- text "Last seen 16:40" (e40): text rgb(86,96,106) 12px regular
- text "3 sessions · 91% load" (e31): text rgb(86,96,106) 12px regular
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-success-ink) = #0c6645 (board #228065)
- text: var(--hx-color-warning-fill) = #f3ad41
- text: var(--hx-color-error) = #ad434b
- background: var(--hx-color-warning-fill) = #f3ad41
- background: var(--hx-color-badge-slate) = #5d6f8c (board #4875a4)
- background: var(--hx-color-success) = #0c6645 (board #228065)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "62% load" (p10) at 43,105, 56x14px
- text "91% load" (p12) at 165,105, 56x14px
- text "Box" (p13) at 287,89, 25x14px
- text "Offline" (p14) at 287,105, 39x14px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Computers" (e12)
- text "Healthy" (e19)
- text "4 sessions · 62% load" (e22)
- text "High load" (e28)
- text "3 sessions · 91% load" (e31)
- text "Last seen 16:40" (e40)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e71 text "11 in the next 14 days · 2 due now"
- e72 text "New reminder"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "New reminder"
- 12px text: "11 in the next 14 days · 2 du..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "New reminder" (e72): 133x42px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 6px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "11 in the next 14 days · 2 due now" (e71): text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #5b6876)
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf (board #b4bfcc)
- text: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "11 in the next 14 days · 2 due now" (p6) at 16,85, 227x15px
- text "New reminder" (p7) at 266,86, 92x16px
- button "New reminder" (p7) at 251,72, 122x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

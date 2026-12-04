Contract rows, fixed by the build before you started (design element, kind, example value):
- e84 text "Latest login · Atlas-Mac"
- e85 text "Latest login: github.com via Atlas-Mac, 2 min ago"

Look, read from the approved design by script and judged by the shared tester:
- one box (e82) around the 2 rows from text "Latest login · Atlas-Mac" (e84) to text "Latest login: github.com via Atlas-Mac, 2 min..." (e85)
- 13px text: "Latest login · Atlas-Mac"
- 12px text: "Latest login: github.com via ..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e82): 360x86px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px
- text "Latest login · Atlas-Mac" (e84): text rgb(13,26,38) 13px bold
- text "Latest login: github.com via Atlas-Mac, 2 min..." (e85): text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Latest login · Atlas-Mac" (p18) at 33,535, 183x18px
- text "Latest login: github.com via Atlas-Mac, 2 min..." (p19) at 33,583, 299x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

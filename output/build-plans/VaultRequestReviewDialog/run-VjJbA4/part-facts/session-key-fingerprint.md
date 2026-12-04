Contract rows, fixed by the build before you started (design element, kind, example value):
- e68 text "Session key fingerprint"
- e69 text "SHA256:4f:9a:1c:7e:22:b0"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "Session key fingerprint", "SHA256:4f:9a:1c:7e:22:b0"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "SHA256:4f:9a:1c:7e:22:b0" (e69): 630x37px, background rgb(242,239,227), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px, text rgb(13,26,38) 13px regular
- text "Session key fingerprint" (e68): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Session key fingerprint" (p20) at 33,530, 169x18px
- text "SHA256:4f:9a:1c:7e:22:b0" (p21) at 33,557, 202x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

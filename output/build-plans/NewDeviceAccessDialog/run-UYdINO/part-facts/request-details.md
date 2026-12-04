Contract rows, fixed by the build before you started (design element, kind, example value):
- e195 text "Account"
- e196 text "Personal account"
- e198 text "Name it gave itself"
- e199 text "harbor-mbp-2"
- e201 text "Platform"
- e202 text "macOS 26.1, MacBook Pro"
- e204 text "Requested"
- e205 text "23:58 from Lisbon, PT"

Look, read from the approved design by script and judged by the shared tester:
- one box (e193) around the 8 rows from text "Account" (e195) to text "23:58 from Lisbon, PT" (e205)
- 14px text: "Personal account", "harbor-mbp-2", "macOS 26.1, MacBook Pro", "23:58 from Lisbon, PT"
- 13px text: "Account", "Name it gave itself", "Platform", "Requested"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e193): 550x169px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 4px 16px 4px 16px
- text "Account" (e195): text rgb(86,96,106) 13px regular
- text "Platform" (e201): text rgb(86,96,106) 13px regular
- text "Requested" (e204): text rgb(86,96,106) 13px regular
- text "harbor-mbp-2" (e199): text rgb(26,35,48) 14px regular
- text "Name it gave itself" (e198): text rgb(86,96,106) 13px regular
- text "Personal account" (e196): text rgb(26,35,48) 14px regular
- text "23:58 from Lisbon, PT" (e205): text rgb(26,35,48) 14px regular
- text "macOS 26.1, MacBook Pro" (e202): text rgb(26,35,48) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x780: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Account" (p2) at 31,100, 51x15px
- text "Personal account" (p3) at 31,120, 124x18px
- text "Name it gave itself" (p4) at 31,164, 113x15px
- text "harbor-mbp-2" (p5) at 31,183, 102x18px
- text "Platform" (p6) at 31,227, 53x15px
- text "macOS 26.1, MacBook Pro" (p7) at 31,247, 188x18px
- text "Requested" (p8) at 31,291, 65x15px
- text "23:58 from Lisbon, PT" (p9) at 31,310, 160x18px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

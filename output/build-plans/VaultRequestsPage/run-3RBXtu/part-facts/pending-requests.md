Contract rows, fixed by the build before you started (design element, kind, example value):
- e66 text "Pending requests"
- e69 text "Sign in to github.com"
- e70 text "Atlas-Mac, tracker item TRK-2041, needs a verification code"
- e71 text "42s"
- e74 text "Open AWS console"
- e75 text "dcnuc3, approval only"
- e76 text "180s"
- e79 text "Import 14 passwords from Chrome"
- e80 text "Waiting for confirmation"
- e81 text "95s"

Look, read from the approved design by script and judged by the shared tester:
- one box (e64) around the 10 rows from text "Pending requests" (e66) to text "95s" (e81)
- 13px text: "Pending requests", "Sign in to github.com", "Open AWS console", "Import 14 passwords from Chrome"
- 12px text: "42s", "180s", "95s"
- 11px text: "Atlas-Mac, tracker item TRK-2...", "dcnuc3, approval only", "Waiting for confirmation"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e64): 786x237px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px
- text "42s" (e71): text rgb(86,96,106) 12px regular
- text "95s" (e81): text rgb(86,96,106) 12px regular
- text "180s" (e76): text rgb(86,96,106) 12px regular
- text "Pending requests" (e66): text rgb(13,26,38) 13px bold
- text "Atlas-Mac, tracker item TRK-2041, needs a ver..." (e70): text rgb(86,96,106) 11px regular
- text "Waiting for confirmation" (e80): text rgb(86,96,106) 11px regular
- text "dcnuc3, approval only" (e75): text rgb(86,96,106) 11px regular
- text "Open AWS console" (e74): text rgb(13,26,38) 13px bold
- text "Sign in to github.com" (e69): text rgb(13,26,38) 13px bold
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Pending requests" (p8) at 33,253, 136x18px
- text "Sign in to github.com" (p9) at 33,300, 152x18px
- text "Atlas-Mac, tracker item TRK-2041, needs a ver..." (p10) at 33,323, 259x34px
- text "42s" (p11) at 334,320, 23x16px
- text "Open AWS console" (p12) at 33,383, 136x18px
- text "dcnuc3, approval only" (p13) at 33,407, 133x16px
- text "180s" (p14) at 326,395, 31x16px
- text "Import 14 passwords from Chrome" (p15) at 33,449, 248x18px
- text "Waiting for confirmation" (p16) at 33,473, 146x16px
- text "95s" (p17) at 334,461, 23x16px
- button "Sign in to github.com Atlas-Mac, tracker item..." (p22) at 17,288, 356x82px
- button "Open AWS console dcnuc3, approval only 180s" (p23) at 17,371, 356x65px
- button "Import 14 passwords from Chrome Waiting for c..." (p24) at 17,437, 356x65px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

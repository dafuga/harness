Contract rows, fixed by the build before you started (design element, kind, example value):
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
- 13px text: "Sign in to github.com", "Open AWS console", "Import 14 passwords from Chrome"
- 12px text: "42s", "180s", "95s"
- 11px text: "Atlas-Mac, tracker item TRK-2...", "dcnuc3, approval only", "Waiting for confirmation"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "42s" (e71): text rgb(86,96,106) 12px regular
- text "95s" (e81): text rgb(86,96,106) 12px regular
- text "180s" (e76): text rgb(86,96,106) 12px regular
- text "Atlas-Mac, tracker item TRK-2041, needs a ver..." (e70): text rgb(86,96,106) 11px regular
- text "Waiting for confirmation" (e80): text rgb(86,96,106) 11px regular
- text "dcnuc3, approval only" (e75): text rgb(86,96,106) 11px regular
- text "Open AWS console" (e74): text rgb(13,26,38) 13px bold
- text "Sign in to github.com" (e69): text rgb(13,26,38) 13px bold
- text "Import 14 passwords from Chrome" (e79): text rgb(13,26,38) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

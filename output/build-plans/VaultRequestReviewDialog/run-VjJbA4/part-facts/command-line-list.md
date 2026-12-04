Contract rows, fixed by the build before you started (design element, kind, example value):
- e74 text "git"
- e75 text "push"
- e76 text "origin"
- e77 text "design/j8xn9q-missing-screens"

Look, read from the approved design by script and judged by the shared tester:
- 13px text: "git", "push", "origin", "design/j8xn9q-missing-screens"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "git" (e74): text rgb(13,26,38) 13px regular
- text "push" (e75): text rgb(13,26,38) 13px regular
- text "origin" (e76): text rgb(13,26,38) 13px regular
- text "design/j8xn9q-missing-screens" (e77): text rgb(13,26,38) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26

Contract rows, fixed by the build before you started (design element, kind, example value):
- e44 text "Broker"
- e45 text "Atlas-Mac"
- e47 text "Service"
- e48 text "github.com"
- e50 text "Action"
- e51 text "Sign in"
- e53 text "Account"
- e54 text "daniel@github"
- e55 text "Comes from the vault item 'GitHub'."
- e57 text "Tracker item"
- e58 text "TRK-2041"
- e60 text "Session"
- e61 text "s-7f3a"

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Atlas-Mac", "github.com", "Sign in", "daniel@github", "TRK-2041", "s-7f3a"
- 12px text: "Broker", "Service", "Action", "Account", "Comes from the vault item 'Gi...", "Tracker item" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Broker" (e44): text rgb(86,96,106) 12px regular
- text "Service" (e47): text rgb(86,96,106) 12px regular
- text "Action" (e50): text rgb(86,96,106) 12px regular
- text "Account" (e53): text rgb(86,96,106) 12px regular
- text "Comes from the vault item 'GitHub'." (e55): text rgb(86,96,106) 12px regular
- text "Tracker item" (e57): text rgb(86,96,106) 12px regular
- text "Session" (e60): text rgb(86,96,106) 12px regular
- text "Atlas-Mac" (e45): text rgb(13,26,38) 14px bold
- text "github.com" (e48): text rgb(13,26,38) 14px bold
- text "Sign in" (e51): text rgb(13,26,38) 14px bold
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-text) = #0d1a26

Contract rows, fixed by the build before you started (design element, kind, example value):
- e84 text "Harness"
- e85 text "Queued #1"
- e86 text "Show the design canvas on iPhone"
- e88 text "Sol 6.2"
- e89 text "MacBook 2"

Look, read from the approved design by script and judged by the shared tester:
- one box (e82) around the 5 rows from text "Harness" (e84) to text "MacBook 2" (e89)
- 14px text: "Show the design canvas on iPhone"
- 12px text: "Harness", "Queued #1", "Sol 6.2", "MacBook 2"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e82): 319x90px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 8px, padding 10px 12px 10px 12px
- text "Sol 6.2" (e88): 57x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "MacBook 2" (e89): 82x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Harness" (e84): text rgb(86,96,106) 12px bold
- text "Queued #1" (e85): text rgb(86,96,106) 12px regular
- text "Show the design canvas on iPhone" (e86): text rgb(13,26,38) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650

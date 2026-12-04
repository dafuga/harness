Contract rows, fixed by the build before you started (design element, kind, example value):
- e72 text "CS"
- e75 text "Chief of Staff"
- e76 text "Working"
- e77 text "Watching 9 sessions · Studio Mac"
- e78 text "Open chat"
- e78 button "Open chat"

Look, read from the approved design by script and judged by the shared tester:
- text "CS" (e72): background var(--hx-color-selected)
- text "Working" (e76): background var(--hx-color-selected)
- one box (e70) around the 5 rows from text "CS" (e72) to button "Open chat" (e78)
- 13px text: "Chief of Staff", "Open chat"
- 12px text: "CS", "Watching 9 sessions · Studio Mac"
- 11px text: "Working"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e70): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- text "Working" (e76): 68x18px, background rgb(236,237,238), radius pill, padding 0px 7px 0px 7px, text rgb(12,102,69) 11px regular
- text "CS" (e72): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px bold
- text "Open chat" (e78): 342x42px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 13px regular
- text "Chief of Staff" (e75): text rgb(13,26,38) 13px bold
- text "Watching 9 sessions · Studio Mac" (e77): text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc (board #d5dbe3)
- background: var(--hx-color-selected) = #ecedee (board #dde9e5)
- border: var(--hx-color-success-line) = #a7ccc1 (board #9ec2b5)
- text: var(--hx-color-success-ink) = #0c6645
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #505c69)
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)

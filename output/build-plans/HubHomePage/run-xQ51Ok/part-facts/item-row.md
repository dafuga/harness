Contract rows, fixed by the build before you started (design element, kind, example value):
- e117 text "Approve the Atlas release candidate"
- e118 text "Atlas · asked 40 min ago"
- e119 text "Needs you"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e119): background var(--hx-color-error-soft)
- 13px text: "Approve the Atlas release can..."
- 11px text: "Atlas · asked 40 min ago"
- 10px text: "Needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e119): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- text "Atlas · asked 40 min ago" (e118): text rgb(86,96,106) 11px regular
- text "Approve the Atlas release candidate" (e117): text rgb(13,26,38) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-error-soft) = #fdeaeb
- text: var(--hx-color-error-ink) = #a1181f

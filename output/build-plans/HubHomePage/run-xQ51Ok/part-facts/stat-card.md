Contract rows, fixed by the build before you started (design element, kind, example value):
- e84 text "Blocked"
- e85 text "4"
- e86 text "2 waiting on you"

Look, read from the approved design by script and judged by the shared tester:
- one box (e80) around the 3 rows from text "Blocked" (e84) to text "2 waiting on you" (e86)
- icon beside "Blocked" (e82): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>
- 28px text: "4"
- 12px text: "Blocked"
- 11px text: "2 waiting on you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e80): 182x110px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- text "Blocked" (e84): text rgb(59,70,80) 12px regular
- text "2 waiting on you" (e86): text rgb(86,96,106) 11px regular
- text "4" (e85): text rgb(13,26,38) 28px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-supporting) = #3b4650
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a

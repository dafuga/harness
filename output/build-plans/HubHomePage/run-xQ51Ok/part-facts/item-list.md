Contract rows, fixed by the build before you started (design element, kind, example value):
- e112 text "Needs you"
- e113 text "3"
- e114 text "Open Tasks"
- e117 text "Approve the Atlas release candidate"
- e118 text "Atlas · asked 40 min ago"
- e119 text "Needs you"
- e122 text "Pick a name for the Birch beta"
- e123 text "Birch · asked 12 min ago"
- e124 text "Needs you"
- e127 text "Sign in to the Cedar store account"
- e128 text "Cedar · asked 5 min ago"
- e129 text "Needs you"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e119): background var(--hx-color-error-soft)
- text "Needs you" (e124): background var(--hx-color-error-soft)
- text "Needs you" (e129): background var(--hx-color-error-soft)
- one box (e110) around the 12 rows from text "Needs you" (e112) to text "Needs you" (e129)
- 13px text: "Needs you", "3", "Approve the Atlas release can...", "Pick a name for the Birch beta", "Sign in to the Cedar store ac..."
- 11px text: "Open Tasks", "Atlas · asked 40 min ago", "Birch · asked 12 min ago", "Cedar · asked 5 min ago"
- 10px text: "Needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e110): 571x235px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px
- text "Needs you" (e119): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- text "Needs you" (e124): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- text "Needs you" (e129): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- text "3" (e113): text rgb(86,96,106) 13px regular
- text "Open Tasks" (e114): text rgb(86,96,106) 11px regular
- text "Needs you" (e112): text rgb(13,26,38) 13px bold
- text "Birch · asked 12 min ago" (e123): text rgb(86,96,106) 11px regular
- text "Cedar · asked 5 min ago" (e128): text rgb(86,96,106) 11px regular
- text "Pick a name for the Birch beta" (e122): text rgb(13,26,38) 13px regular
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-error-soft) = #fdeaeb
- text: var(--hx-color-error-ink) = #a1181f

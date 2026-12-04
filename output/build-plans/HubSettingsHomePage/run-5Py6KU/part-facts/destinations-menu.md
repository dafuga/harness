Contract rows, fixed by the build before you started (design element, kind, example value):
- e53 text "Projects"
- e58 text "Devices"
- e59 text "3 paired"
- e64 text "Vault"
- e65 text "2 requests waiting"
- e70 text "Needs you inbox"
- e75 text "Plans and schedule"
- e80 text "Agent settings"
- e85 text "Design options"
- e86 text "3 designs"
- e89 text "Download apps"

Look, read from the approved design by script and judged by the shared tester:
- one box (e50) around the 11 rows from text "Projects" (e53) to text "Download apps" (e89)
- icon beside "Projects" (e54) and 6 more like it: <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 14px text: "Projects", "Devices", "Vault", "Needs you inbox", "Plans and schedule", "Agent settings" and 2 more
- 12px text: "3 paired", "2 requests waiting", "3 designs"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e50): 696x446px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- text "Agent settings" (e80): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Download apps" (e89): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Needs you inbox" (e70): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Plans and schedule" (e75): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "3 paired" (e59): text rgb(86,96,106) 12px regular
- text "Projects" (e53): text rgb(13,26,38) 14px bold
- text "Devices" (e58): text rgb(13,26,38) 14px bold
- text "3 designs" (e86): text rgb(86,96,106) 12px regular
- text "2 requests waiting" (e65): text rgb(86,96,106) 12px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)

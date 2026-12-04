Contract rows, fixed by the build before you started (design element, kind, example value):
- e70 text "Command details"
- e70 button "Command details"
- e74 text "git"
- e75 text "push"
- e76 text "origin"
- e77 text "design/j8xn9q-missing-screens"
- e80 text "Directory"
- e81 text "/home/harness/projects/harness"
- e83 text "Linux UID"
- e84 text "1001"

Look, read from the approved design by script and judged by the shared tester:
- one box (e73) around the 8 rows from text "git" (e74) to text "1001" (e84)
- icon (e71): <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 14px text: "Command details", "1001"
- 13px text: "git", "push", "origin", "design/j8xn9q-missing-screens", "/home/harness/projects/harness"
- 12px text: "Directory", "Linux UID"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Command details" (e70): 630x39px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px, text rgb(13,26,38) 14px bold
- text "Linux UID" (e83): text rgb(86,96,106) 12px regular
- text "1001" (e84): text rgb(13,26,38) 14px bold
- text "Directory" (e80): text rgb(86,96,106) 12px regular
- text "/home/harness/projects/harness" (e81): text rgb(13,26,38) 13px bold
- text "git" (e74): text rgb(13,26,38) 13px regular
- text "push" (e75): text rgb(13,26,38) 13px regular
- text "origin" (e76): text rgb(13,26,38) 13px regular
- text "design/j8xn9q-missing-screens" (e77): text rgb(13,26,38) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Command details" (p22) at 33,597, 118x17px
- text "git" (p23) at 46,644, 23x15px
- text "push" (p24) at 46,664, 31x15px
- text "origin" (p25) at 46,684, 47x15px
- text "design/j8xn9q-missing-screens" (p26) at 46,704, 227x15px
- text "Directory" (p27) at 33,744, 60x17px
- text "/home/harness/projects/harness" (p28) at 33,767, 235x15px
- text "Linux UID" (p29) at 33,805, 62x17px
- text "1001" (p30) at 325,805, 32x17px
- button "Command details" (p22) at 33,583, 324x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

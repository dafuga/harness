Contract rows, fixed by the build before you started (design element, kind, example value):
- e116 text "23:00"
- e118 text "Nightly tracker backup"
- e119 text "Tracker keeper · the box"
- e126 text "Daily"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Daily" (e121): <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5V6a2 2 0 0 1 2-2h8.5"/><path d="M11 2.5 13 4l-2 1.5"/><path d="M13.5 8.5V10a2 2 0 0 1-2 2H3"/><path d="M5 11.5 3 10l2-1.5"/></svg>; 12x12px; colour var(--hx-color-chip-grey-text) = #33414f
- 15px text: "Nightly tracker backup"
- 14px text: "23:00"
- 13px text: "Tracker keeper · the box"
- 12px text: "Daily"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Daily" (e126): 74x24px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 10px 0px 10px, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "23:00" (e116): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "Tracker keeper · the box" (e119): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Nightly tracker backup" (e118): text rgb(13,26,38) 15px, font-weight 600, letter-spacing normal, line-height 21px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- icon: var(--hx-color-chip-grey-text) = #33414f

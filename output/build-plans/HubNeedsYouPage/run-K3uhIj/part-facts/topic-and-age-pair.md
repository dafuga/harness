Contract rows, fixed by the build before you started (design element, kind, example value):
- e60 text "Atlas · release"
- e61 text "12 min ago"

Look, read from the approved design by script and judged by the shared tester:
- text "Atlas · release" (e60): background var(--hx-color-info-soft)
- icon beside "12 min ago 12 min ago" (e62): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
- 12px text: "Atlas · release", "12 min ago"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Atlas · release" (e60): 115x24px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "12 min ago" (e61): text rgb(86,96,106) 12px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- text: var(--hx-color-info-ink) = #1b5a99
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

Contract rows, fixed by the build before you started (design element, kind, example value):
- e49 text "Tracker inbox page"
- e54 text "2 artboards"
- e55 text "waiting for review"
- e59 text "Vault requests page"
- e64 text "2 artboards"
- e65 text "approved 3 Dec"

Look, read from the approved design by script and judged by the shared tester:
- text "waiting for review" (e55): background var(--hx-color-chip-rec)
- text "approved 3 Dec" (e65): background var(--hx-color-chip-run)
- e56, about 6x6px: painted orange (hue 38)
- e66, about 6x6px: painted green (hue 158)
- icon beside "Tracker inbox page Tracker inbox page" (e51) and 1 more like it: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14l5-4 4 3 3-2 6 5"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a; on a tile (e50) of 32x32px, background var(--hx-color-background) = #f2efe3, border 1px solid rgb(207,214,224), radius 8px
- 14px text: "Tracker inbox page", "Vault requests page"
- 13px text: "2 artboards"
- 12px text: "waiting for review", "approved 3 Dec"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "approved 3 Dec" (e65): 138x24px, background rgb(212,238,226), radius pill, padding 0px 10px 0px 10px, text rgb(12,102,69) 12px bold
- text "waiting for review" (e55): 155x24px, background rgb(236,223,180), radius pill, padding 0px 10px 0px 10px, text rgb(110,76,18) 12px bold
- text "2 artboards" (e54): text rgb(86,96,106) 13px regular
- text "2 artboards" (e64): text rgb(86,96,106) 13px regular
- text "Tracker inbox page" (e49): text rgb(13,26,38) 14px bold
- text "Vault requests page" (e59): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- text: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-chip-run-text) = #0c6645
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)

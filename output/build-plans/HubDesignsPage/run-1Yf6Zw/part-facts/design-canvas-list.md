Contract rows, fixed by the build before you started (design element, kind, example value):
- e49 text "Tracker inbox page"
- e54 text "2 artboards"
- e55 text "waiting for review"
- e59 text "Vault requests page"
- e64 text "2 artboards"
- e65 text "approved 3 Dec"
- e69 text "Hub needs you page"
- e74 text "2 artboards"
- e75 text "approved 3 Dec"
- e79 text "Model picker dialog"
- e84 text "2 artboards"
- e85 text "redraw requested"
- e89 text "Project gate page"
- e94 text "2 artboards"
- e95 text "waiting for review"
- e99 text "Hub settings home"
- e104 text "2 artboards"
- e105 text "approved 3 Dec"

Look, read from the approved design by script and judged by the shared tester:
- text "waiting for review" (e55): background var(--hx-color-chip-rec)
- text "approved 3 Dec" (e65): background var(--hx-color-chip-run)
- text "approved 3 Dec" (e75): background var(--hx-color-chip-run)
- text "redraw requested" (e85): background var(--hx-color-chip-need)
- text "waiting for review" (e95): background var(--hx-color-chip-rec)
- text "approved 3 Dec" (e105): background var(--hx-color-chip-run)
- e56, about 6x6px: painted orange (hue 38)
- e66, about 6x6px: painted green (hue 158)
- one box (e46) around the 18 rows from text "Tracker inbox page" (e49) to text "approved 3 Dec" (e105)
- icon beside "Tracker inbox page Tracker inbox page" (e51) and 5 more like it: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14l5-4 4 3 3-2 6 5"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a; on a tile (e50) of 32x32px, background var(--hx-color-background) = #f2efe3, border 1px solid rgb(207,214,224), radius 8px
- 14px text: "Tracker inbox page", "Vault requests page", "Hub needs you page", "Model picker dialog", "Project gate page", "Hub settings home"
- 13px text: "2 artboards"
- 12px text: "waiting for review", "approved 3 Dec", "redraw requested"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e46): 1156x439px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- text "approved 3 Dec" (e65): 138x24px, background rgb(212,238,226), radius pill, padding 0px 10px 0px 10px, text rgb(12,102,69) 12px bold
- text "approved 3 Dec" (e75): 138x24px, background rgb(212,238,226), radius pill, padding 0px 10px 0px 10px, text rgb(12,102,69) 12px bold
- text "approved 3 Dec" (e105): 138x24px, background rgb(212,238,226), radius pill, padding 0px 10px 0px 10px, text rgb(12,102,69) 12px bold
- text "redraw requested" (e85): 153x24px, background rgb(243,221,225), radius pill, padding 0px 10px 0px 10px, text rgb(161,24,31) 12px bold
- text "waiting for review" (e55): 155x24px, background rgb(236,223,180), radius pill, padding 0px 10px 0px 10px, text rgb(110,76,18) 12px bold
- text "waiting for review" (e95): 155x24px, background rgb(236,223,180), radius pill, padding 0px 10px 0px 10px, text rgb(110,76,18) 12px bold
- text "2 artboards" (e54): text rgb(86,96,106) 13px regular
- text "2 artboards" (e64): text rgb(86,96,106) 13px regular
- text "2 artboards" (e74): text rgb(86,96,106) 13px regular
- and 9 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- text: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-chip-need) = #f3dde1 (board #f8d6d7)
- text: var(--hx-color-error-ink) = #a1181f
- background: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-chip-run-text) = #0c6645
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-background) = #f2efe3

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x680: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Tracker inbox page" (p3) at 33,149, 172x19px
- text "2 artboards" (p4) at 33,181, 75x15px
- text "waiting for review" (p5) at 142,181, 134x15px
- text "Vault requests page" (p6) at 33,232, 182x19px
- text "approved 3 Dec" (p8) at 142,264, 115x15px
- text "Hub needs you page" (p9) at 33,315, 184x19px
- text "Model picker dialog" (p12) at 33,398, 177x19px
- text "redraw requested" (p14) at 142,430, 131x15px
- text "Project gate page" (p15) at 33,481, 161x19px
- text "Hub settings home" (p18) at 33,564, 171x19px
- button "Tracker inbox page 2 artboards waiting for re..." (p22) at 17,134, 356x82px
- button "Vault requests page 2 artboards approved 3 Dec" (p23) at 17,217, 356x82px
- button "Hub needs you page 2 artboards approved 3 Dec" (p24) at 17,300, 356x82px
- button "Model picker dialog 2 artboards redraw requested" (p25) at 17,383, 356x82px
- button "Project gate page 2 artboards waiting for review" (p26) at 17,466, 356x82px
- button "Hub settings home 2 artboards approved 3 Dec" (p27) at 17,549, 356x82px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

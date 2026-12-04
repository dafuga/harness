Contract rows, fixed by the build before you started (design element, kind, example value):
- e48 text "Open project"
- e48 button "Open project"
- e51 text "New project"
- e51 button "New project"

Look, read from the approved design by script and judged by the shared tester:
- text "Open project" (e48): background var(--hx-color-primary)
- button "Open project" (e48): background var(--hx-color-primary), filled yellow (hue 44)
- icon beside "Open project Open project" (e49): <svg viewBox="0 0 24 24"><path d="M4 7a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg>
- icon beside "New project New project" (e52): <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
- 14px text: "Open project", "New project"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "New project" (e51): 135x36px, background rgb(242,245,250), border 1px solid rgb(183,193,207), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 14px bold
- text "Open project" (e48): 142x36px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Open project" (p3) at 160,127, 98x18px
- text "New project" (p4) at 163,189, 92x18px
- button "Open project" (p3) at 16,110, 358x52px
- button "New project" (p4) at 16,172, 358x52px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

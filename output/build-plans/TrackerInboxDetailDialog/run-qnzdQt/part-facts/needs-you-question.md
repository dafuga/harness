Contract rows, fixed by the build before you started (design element, kind, example value):
- e50 text "Needs you"
- e54 text "Which export format should the weekly report use?"
- e57 text "Keep CSV only"
- e58 text "Recommended"
- e59 text "Exports one file per week."
- e61 text "Add a PDF copy"
- e62 text "Builds a PDF next to each CSV."
- e64 text "Pause the export"
- e65 text "Stops weekly exports until you restart them."
- e67 text "Other…"
- e68 text "Write a different answer."

Look, read from the approved design by script and judged by the shared tester:
- text "Recommended" (e58): background var(--hx-color-chip-rec)
- one box (e49) around the 11 rows from text "Needs you" (e50) to text "Write a different answer." (e68)
- one box (e56) around the 3 rows from text "Keep CSV only" (e57) to text "Exports one file per week." (e59)
- one box (e60) around the 2 rows from text "Add a PDF copy" (e61) to text "Builds a PDF next to each CSV." (e62)
- one box (e63) around the 2 rows from text "Pause the export" (e64) to text "Stops weekly exports until you restart them." (e65)
- one box (e66) around the 2 rows from text "Other…" (e67) to text "Write a different answer." (e68)
- icon beside "Needs you Needs you" (e51): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4M8 11v.5"/></svg>
- 16.5px text: "Which export format should th..."
- 14px text: "Keep CSV only", "Add a PDF copy", "Pause the export", "Other…"
- 12.5px text: "Exports one file per week.", "Builds a PDF next to each CSV.", "Stops weekly exports until yo...", "Write a different answer."
- 12px text: "Needs you"
- 11.5px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e49): 862x198px, background rgb(241,233,207), border 1px solid rgb(214,196,138), radius 12px, padding 18px 20px 18px 20px
- text "Recommended" (e58): 102x20px, background rgb(236,223,180), radius pill, padding 0px 8px 0px 8px, text rgb(94,69,0) 11.5px bold
- text "Exports one file per week." (e59): text rgb(111,118,131) 12.5px regular
- text "Write a different answer." (e68): text rgb(111,118,131) 12.5px regular
- text "Add a PDF copy" (e61): text rgb(26,35,48) 14px bold
- text "Pause the export" (e64): text rgb(26,35,48) 14px bold
- text "Other…" (e67): text rgb(26,35,48) 14px bold
- text "Builds a PDF next to each CSV." (e62): text rgb(111,118,131) 12.5px regular
- text "Stops weekly exports until you restart them." (e65): text rgb(111,118,131) 12.5px regular
- text "Keep CSV only" (e57): text rgb(26,35,48) 14px bold
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Needs you" (p5) at 31,113, 81x18px
- text "Which export format should the weekly report ..." (p6) at 31,144, 280x39px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

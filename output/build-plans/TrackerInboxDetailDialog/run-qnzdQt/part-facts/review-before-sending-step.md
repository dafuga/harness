Contract rows, fixed by the build before you started (design element, kind, example value):
- e86 text "Send this note to ?"
- e87 text "Weekly report export format"
- e88 text "Use the CSV export for finance."
- e90 text "Confirm and send"
- e90 button "Confirm and send"
- e93 text "Edit"
- e93 button "Edit"
- e94 text "Cancel"
- e94 button "Cancel"

Look, read from the approved design by script and judged by the shared tester:
- text "Confirm and send" (e90): background var(--hx-color-primary)
- button "Confirm and send" (e90): background var(--hx-color-primary), filled yellow (hue 42)
- icon beside "Confirm and send Confirm and send" (e91): <svg viewBox="0 0 16 16"><path d="M2 8l12-6-4 12-2-5z"/></svg>
- 14.5px text: "Send this note to ?", "Weekly report export format"
- 14px text: "Use the CSV export for finance."
- 13.5px text: "Confirm and send", "Edit", "Cancel"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e85): 820x138px, border-top 1px dashed rgb(207,214,224), square corners, padding 16px 0px 0px 0px
- text "Edit" (e93): 56x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 13.5px bold
- text "Confirm and send" (e90): 169x36px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 14px 0px 14px, text rgb(255,255,255) 13.5px bold
- text "Use the CSV export for finance." (e88): 820x40px, background rgb(242,238,223), border-left 3px solid rgb(214,196,138), radius 8px, padding 10px 14px 10px 14px, text rgb(26,35,48) 14px regular
- text "Cancel" (e94): text rgb(111,118,131) 13.5px bold
- text "Weekly report export format" (e87): text rgb(26,35,48) 14.5px bold
- text "Send this note to ?" (e86): text rgb(26,35,48) 14.5px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Weekly report export format" (p1) at 16,28, 289x26px
- text "Send this note to" (p21) at 31,827, 114x17px
- text "Use the CSV export for finance." (p23) at 46,866, 204x17px
- text "Confirm and send" (p24) at 132,917, 126x18px
- text "Edit" (p25) at 98,973, 26x17px
- text "Cancel" (p26) at 256,973, 46x17px
- button "Confirm and send" (p24) at 31,903, 328x46px
- button "Edit" (p25) at 31,959, 160x46px
- button "Cancel" (p26) at 199,959, 160x46px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Send this note to ?" (e86)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

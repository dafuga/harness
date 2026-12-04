Contract rows, fixed by the build before you started (design element, kind, example value):
- e244 text "Reminder"
- e247 text "Area"
- e249 text "Work"
- e249 button "Work"
- e250 text "Personal"
- e250 button "Personal"
- e252 text "When"
- e255 text "Date"
- e258 text "Time (optional)"
- e261 text "Cancel"
- e261 button "Cancel"
- e262 text "Add reminder"
- e262 button "Add reminder"
- e241 text "New reminder"

Look, read from the approved design by script and judged by the shared tester:
- one box (e240) around the 10 rows from text "New reminder" (e241) to button "Add reminder" (e262)
- 20px text: "New reminder"
- 14px text: "Work", "Personal", "Cancel", "Add reminder"
- 12px text: "Reminder", "Area", "When", "Date", "Time (optional)"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Cancel" (e261): 84x40px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 18px 0px 18px, text rgb(13,26,38) 14px bold
- text "Add reminder" (e262): 130x40px, background rgb(227,230,235), radius 8px, padding 0px 18px 0px 18px, text rgb(68,77,88) 14px bold
- text "Work" (e249): 207x40px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius 8px, padding 0px 12px 0px 12px, text rgb(51,65,79) 14px regular
- text "Personal" (e250): 207x40px, background rgb(246,245,239), border 1px solid rgb(201,196,172), radius 8px, padding 0px 12px 0px 12px, text rgb(51,65,79) 14px regular
- text "Date" (e255): text rgb(86,96,106) 12px bold
- text "Time (optional)" (e258): text rgb(86,96,106) 12px bold
- text "Reminder" (e244): text rgb(86,96,106) 12px bold
- text "Area" (e247): text rgb(86,96,106) 12px bold
- text "When" (e252): text rgb(86,96,106) 12px bold
- text "New reminder" (e241): text rgb(13,26,38) 20px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #505c69)
- background: var(--hx-color-option) = #f6f5ef
- border: var(--hx-color-option-line) = #c9c4ac
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x660: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "New reminder" (p1) at 20,21, 144x26px
- text "Reminder" (p2) at 20,69, 65x17px
- text "Work" (p3) at 37,175, 40x18px
- text "Personal" (p4) at 37,235, 66x18px
- text "Date" (p5) at 20,291, 32x17px
- text "Time (optional)" (p6) at 20,389, 103x17px
- text "Cancel" (p7) at 169,539, 52x18px
- text "Add reminder" (p8) at 144,601, 102x18px
- dialog "New reminder" (p1) at 0,0, 390x660px
- textbox "Reminder" (p10) at 21,95, 348x46px
- button "Work" (p3) at 20,158, 350x52px
- button "Personal" (p4) at 20,218, 350x52px
- textbox "Date" (p13) at 21,317, 348x46px
- textbox "Time (optional)" (p14) at 21,415, 348x46px
- button "Cancel" (p7) at 20,522, 350x52px
- button "Add reminder" (p8) at 20,584, 350x52px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Area" (e247)
- text "When" (e252)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Reminder title field: p2, p10
- Area selector: p3, p4
- Date and time fields: p5, p6, p13, p14
- Form actions: p7, p8
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

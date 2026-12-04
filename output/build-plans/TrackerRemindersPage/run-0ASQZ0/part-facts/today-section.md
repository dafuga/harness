Contract rows, fixed by the build before you started (design element, kind, example value):
- e92 text "Today"
- e94 text "Northwind Billing"
- e99 text "Send October usage report to finance"
- e99 button "Send October usage report to finance"
- e103 text "Today, 17:30"
- e104 text "Repeats monthly"
- e106 text "Done"
- e106 button "Done: Send October usage report to finance"
- e109 text "Snooze"
- e109 button "Snooze: Send October usage report to finance"
- e115 text "Check status page at"
- e116 text "status.northwind.dev"
- e118 text "Today, 09:00"
- e118 button "Today, 09:00"
- e120 text "Done"
- e120 button "Done: Check status page at status.northwind.dev"
- e123 text "Snooze"
- e123 button "Snooze: Check status page at status.northwind.dev"
- e129 text "Book dentist check-up"
- e129 button "Book dentist check-up"
- e133 text "Today, 12:00"
- e135 text "Done"
- e135 button "Done: Book dentist check-up"
- e138 text "Snooze"
- e138 button "Snooze: Book dentist check-up"

Look, read from the approved design by script and judged by the shared tester:
- text "Repeats monthly" (e104): background var(--hx-color-info-soft)
- text "Done" (e106): background var(--hx-color-success-soft)
- button "Done: Send October usage report to finance" (e106): background var(--hx-color-success-soft)
- text "Done" (e120): background var(--hx-color-success-soft)
- button "Done: Check status page at status.northwind.dev" (e120): background var(--hx-color-success-soft)
- text "Done" (e135): background var(--hx-color-success-soft)
- button "Done: Book dentist check-up" (e135): background var(--hx-color-success-soft)
- one box (e91) around the 16 rows from text "Today" (e92) to button "Snooze: Book dentist check-up" (e138)
- icon beside "Northwind Billing Northwind Billing" (e95): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>
- icon beside "Send October usage report to finance Send Oct..." (e100) and 1 more like it: <svg viewBox="0 0 20 20"><path d="M8 5l5 5-5 5"/></svg>
- icon beside "Done Done" (e107) and 2 more like it: <svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>
- icon beside "Snooze Snooze" (e110) and 2 more like it: <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/></svg>
- 16px text: "Today"
- 15px text: "Send October usage report to ...", "Check status page at", "status.northwind.dev", "Book dentist check-up"
- 13px text: "Northwind Billing", "Today, 17:30", "Done", "Snooze", "Today, 09:00", "Today, 12:00" and 4 more
- 12px text: "Repeats monthly"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e91): 568x294px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 14px, padding 16px 18px 16px 18px
- text "Today, 09:00" (e118): 99x22px, background rgb(233,238,244), radius 6px, padding 0px 8px 0px 8px, text rgb(27,90,153) 13px bold
- text "Repeats monthly" (e104): 115x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 8px 0px 8px, text rgb(27,90,153) 12px regular
- text "Done" (e106): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Done" (e120): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Done" (e135): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Snooze" (e109): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Snooze" (e123): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Snooze" (e138): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Today, 17:30" (e103): text rgb(59,70,80) 13px regular
- and 7 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1420: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Today" (p12) at 20,387, 49x20px
- text "Northwind Billing" (p13) at 31,429, 108x16px
- text "Send October usage report to finance" (p14) at 31,465, 285x18px
- text "Today, 17:30" (p15) at 42,505, 80x16px
- text "Repeats monthly" (p16) at 152,505, 106x16px
- text "Check status page at" (p19) at 31,612, 164x18px
- text "status.northwind.dev" (p20) at 195,612, 162x18px
- text "Today, 09:00" (p21) at 46,661, 83x16px
- text "Book dentist check-up" (p24) at 31,775, 171x18px
- text "Today, 12:00" (p25) at 42,815, 80x16px
- button "Send October usage report to finance" (p14) at 31,452, 328x44px
- button "Done: Send October usage report to finance" (p52) at 31,536, 160x44px
- button "Snooze: Send October usage report to finance" (p53) at 199,536, 160x44px
- button "Today, 09:00" (p21) at 31,647, 113x44px
- button "Done: Check status page at status.northwind.dev" (p55) at 31,699, 160x44px
- button "Snooze: Check status page at status.northwind..." (p56) at 199,699, 160x44px
- button "Book dentist check-up" (p24) at 31,762, 328x44px
- button "Done: Book dentist check-up" (p58) at 31,846, 160x44px
- button "Snooze: Book dentist check-up" (p59) at 199,846, 160x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

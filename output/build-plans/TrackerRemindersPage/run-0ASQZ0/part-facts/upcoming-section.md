Contract rows, fixed by the build before you started (design element, kind, example value):
- e143 text "Upcoming"
- e145 text "Payroll Export"
- e150 text "Review reconciliation sheet"
- e150 button "Review reconciliation sheet"
- e154 text "Tomorrow, 10:00"
- e155 text "Deadline 5 Dec"
- e157 text "Done"
- e157 button "Done: Review reconciliation sheet"
- e160 text "Snooze"
- e160 button "Snooze: Review reconciliation sheet"
- e166 text "Renew domain for harbourapp.io"
- e166 button "Renew domain for harbourapp.io"
- e170 text "Mon 7 Dec, 09:00"
- e171 text "Repeats yearly"
- e173 text "Done"
- e173 button "Done: Renew domain for harbourapp.io"
- e176 text "Snooze"
- e176 button "Snooze: Renew domain for harbourapp.io"

Look, read from the approved design by script and judged by the shared tester:
- text "Deadline 5 Dec" (e155): background var(--hx-color-warning-soft)
- text "Done" (e157): background var(--hx-color-success-soft)
- button "Done: Review reconciliation sheet" (e157): background var(--hx-color-success-soft)
- text "Repeats yearly" (e171): background var(--hx-color-info-soft)
- text "Done" (e173): background var(--hx-color-success-soft)
- button "Done: Renew domain for harbourapp.io" (e173): background var(--hx-color-success-soft)
- one box (e142) around the 12 rows from text "Upcoming" (e143) to button "Snooze: Renew domain for harbourapp.io" (e176)
- icon beside "Payroll Export Payroll Export" (e146): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>
- icon beside "Review reconciliation sheet Review reconcilia..." (e151) and 1 more like it: <svg viewBox="0 0 20 20"><path d="M8 5l5 5-5 5"/></svg>
- icon beside "Done Done" (e158) and 1 more like it: <svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>
- icon beside "Snooze Snooze" (e161) and 1 more like it: <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/></svg>
- 16px text: "Upcoming"
- 15px text: "Review reconciliation sheet", "Renew domain for harbourapp.io"
- 13px text: "Payroll Export", "Tomorrow, 10:00", "Done", "Snooze", "Mon 7 Dec, 09:00" and 1 more
- 12px text: "Deadline 5 Dec", "Repeats yearly"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e142): 568x223px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 14px, padding 16px 18px 16px 18px
- text "Repeats yearly" (e171): 103x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 8px 0px 8px, text rgb(27,90,153) 12px regular
- text "Deadline 5 Dec" (e155): 105x22px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 0px 8px 0px 8px, text rgb(110,76,18) 12px regular
- text "Done" (e157): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Done" (e173): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Snooze" (e160): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Snooze" (e176): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Tomorrow, 10:00" (e154): text rgb(59,70,80) 13px regular
- text "Mon 7 Dec, 09:00" (e170): text rgb(59,70,80) 13px regular
- text "Review reconciliation sheet" (e150): text rgb(13,26,38) 15px bold
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1420: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Upcoming" (p28) at 20,920, 83x20px
- text "Payroll Export" (p29) at 31,962, 88x16px
- text "Review reconciliation sheet" (p30) at 31,998, 207x18px
- text "Tomorrow, 10:00" (p31) at 42,1038, 106x16px
- text "Deadline 5 Dec" (p32) at 178,1038, 95x16px
- text "Renew domain for harbourapp.io" (p35) at 31,1145, 247x18px
- text "Mon 7 Dec, 09:00" (p36) at 42,1185, 112x16px
- text "Repeats yearly" (p37) at 184,1185, 94x16px
- button "Review reconciliation sheet" (p30) at 31,985, 328x44px
- button "Done: Review reconciliation sheet" (p61) at 31,1069, 160x44px
- button "Snooze: Review reconciliation sheet" (p62) at 199,1069, 160x44px
- button "Renew domain for harbourapp.io" (p35) at 31,1132, 328x44px
- button "Done: Renew domain for harbourapp.io" (p64) at 31,1216, 160x44px
- button "Snooze: Renew domain for harbourapp.io" (p65) at 199,1216, 160x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

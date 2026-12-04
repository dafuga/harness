Contract rows, fixed by the build before you started (design element, kind, example value):
- e55 text "Overdue"
- e57 text "Harbour Mobile"
- e62 text "Renew Apple developer certificate"
- e62 button "Renew Apple developer certificate"
- e66 text "Overdue by 2 days"
- e68 text "Done"
- e68 button "Done: Renew Apple developer certificate"
- e71 text "Snooze"
- e71 button "Snooze: Renew Apple developer certificate"
- e77 text "Pay council tax instalment"
- e77 button "Pay council tax instalment"
- e81 text "Overdue by 3 days"
- e82 text "Deadline 30 Nov"
- e84 text "Done"
- e84 button "Done: Pay council tax instalment"
- e87 text "Snooze"
- e87 button "Snooze: Pay council tax instalment"

Look, read from the approved design by script and judged by the shared tester:
- text "Done" (e68): background var(--hx-color-success-soft)
- button "Done: Renew Apple developer certificate" (e68): background var(--hx-color-success-soft)
- text "Deadline 30 Nov" (e82): background var(--hx-color-warning-soft)
- text "Done" (e84): background var(--hx-color-success-soft)
- button "Done: Pay council tax instalment" (e84): background var(--hx-color-success-soft)
- one box (e54) around the 11 rows from text "Overdue" (e55) to button "Snooze: Pay council tax instalment" (e87)
- icon beside "Harbour Mobile Harbour Mobile" (e58): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>
- icon beside "Renew Apple developer certificate Renew Apple..." (e63) and 1 more like it: <svg viewBox="0 0 20 20"><path d="M8 5l5 5-5 5"/></svg>
- icon beside "Done Done" (e69) and 1 more like it: <svg viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>
- icon beside "Snooze Snooze" (e72) and 1 more like it: <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/></svg>
- 16px text: "Overdue"
- 15px text: "Renew Apple developer certifi...", "Pay council tax instalment"
- 13px text: "Harbour Mobile", "Overdue by 2 days", "Done", "Snooze", "Overdue by 3 days" and 1 more
- 12px text: "Deadline 30 Nov"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e54): 568x223px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 14px, padding 16px 18px 16px 18px
- text "Deadline 30 Nov" (e82): 113x22px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 0px 8px 0px 8px, text rgb(110,76,18) 12px regular
- text "Done" (e68): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Done" (e84): 81x32px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius 8px, padding 0px 12px 0px 12px, text rgb(12,102,69) 13px bold
- text "Snooze" (e71): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Snooze" (e87): 95x32px, border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(59,70,80) 13px bold
- text "Overdue by 2 days" (e66): text rgb(161,24,31) 13px bold
- text "Overdue by 3 days" (e81): text rgb(161,24,31) 13px bold
- text "Pay council tax instalment" (e77): text rgb(13,26,38) 15px bold
- text "Renew Apple developer certificate" (e62): text rgb(13,26,38) 15px bold
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1420: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Overdue" (p1) at 20,17, 69x20px
- text "Harbour Mobile" (p2) at 31,59, 98x16px
- text "Pay council tax instalment" (p7) at 31,242, 198x18px
- text "Overdue by 3 days" (p8) at 42,282, 117x16px
- text "Deadline 30 Nov" (p9) at 189,282, 104x16px
- button "Pay council tax instalment" (p7) at 31,229, 328x44px
- button "Done: Pay council tax instalment" (p49) at 31,313, 160x44px
- button "Snooze: Pay council tax instalment" (p50) at 199,313, 160x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

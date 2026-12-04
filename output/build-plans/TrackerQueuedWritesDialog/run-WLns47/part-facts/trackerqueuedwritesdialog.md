Contract rows, fixed by the build before you started (design element, kind, example value):
- e48 text "Your writes"
- e51 text "Move 'Renew car insurance' to Done"
- e53 text "Pending"
- e55 text "Review and discard"
- e55 button "Review and discard"
- e57 text "Add note to 'Office move checklist'"
- e59 text "Acknowledged"
- e62 text "Set due date for 'Quarterly budget review' to 14 Dec"
- e64 text "Conflict"
- e66 text "Review and discard"
- e66 button "Review and discard"
- e68 text "Rename 'Garden plan' to 'Garden plan 2027'"
- e70 text "Rejected"
- e74 text "Discard it? It will not reach the Tracker."
- e76 text "Confirm discard"
- e76 button "Confirm discard"
- e77 text "Keep it"
- e77 button "Keep it"
- e6 text "Harness Hub"
- e11 text "Home"
- e16 text "Tasks"
- e21 text "Reminders"
- e26 text "Agents"
- e30 text "Projects"
- e35 text "Scheduled"
- e40 text "Plans"
- e45 text "Settings"

Look, read from the approved design by script and judged by the shared tester:
- text "Pending" (e53): background var(--ask)
- text "Acknowledged" (e59): background var(--green)
- text "Conflict" (e64): background var(--pink)
- text "Confirm discard" (e76): background var(--pink)
- button "Confirm discard" (e76): background var(--pink)
- one box (e47) around the 11 rows from text "Your writes" (e48) to text "Rejected" (e70)
- one box (e73) around the 3 rows from text "Discard it? It will not reach the Tracker." (e74) to button "Keep it" (e77)
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 16 16"><rect x="1" y="1" width="14" height="14" rx="4"/></svg>
- icon beside "Home" (e9): <svg viewBox="0 0 20 20"><path d="M3 9l7-6 7 6v8a1 1 0 0 1-1 1h-4v-5H8v5H4a1 1 0 0 1-1-1z"/></svg>
- icon beside "Tasks" (e13): <svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="3"/><path d="M7 10l2 2 4-4"/></svg>
- icon beside "Reminders" (e18): <svg viewBox="0 0 20 20"><path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 2h-13z"/><path d="M8.5 17.5a1.5 1.5 0 0 0 3 0"/></svg>
- icon beside "Agents" (e23): <svg viewBox="0 0 20 20"><rect x="4" y="6" width="12" height="10" rx="3"/><path d="M10 3v3M7.5 11h.01M12.5 11h.01"/></svg>
- icon beside "Projects" (e28): <svg viewBox="0 0 20 20"><path d="M3 6a1 1 0 0 1 1-1h4l2 2h6a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled" (e32): <svg viewBox="0 0 20 20"><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 3v3M13 3v3"/></svg>
- icon beside "Plans" (e37): <svg viewBox="0 0 20 20"><path d="M4 5l4-2 4 2 4-2v12l-4 2-4-2-4 2z"/><path d="M8 3v12M12 5v12"/></svg>
- icon beside "Settings" (e42): <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="2.5"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/></svg>
- 18px text: "Your writes"
- 15px text: "Harness Hub"
- 14.5px text: "Move 'Renew car insurance' to...", "Add note to 'Office move chec...", "Set due date for 'Quarterly b...", "Rename 'Garden plan' to 'Gard..."
- 14px text: "Discard it? It will not reach...", "Confirm discard", "Keep it", "Home", "Tasks", "Reminders" and 5 more
- 13px text: "Review and discard"
- 12px text: "Pending", "Acknowledged", "Conflict", "Rejected"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Conflict" (e64): 69x23px, background rgb(246,217,220), radius pill, padding 3px 10px 3px 10px, text rgb(163,34,46) 12px bold
- text "Pending" (e53): 70x23px, background rgb(241,233,207), border 1px solid rgb(214,196,138), radius pill, padding 3px 10px 3px 10px, text rgb(138,106,16) 12px bold
- text "Rejected" (e70): 74x23px, background rgb(227,230,234), radius pill, padding 3px 10px 3px 10px, text rgb(68,77,88) 12px bold
- text "Acknowledged" (e59): 109x23px, background rgb(205,238,224), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px bold
- text "Keep it" (e77): 77x37px, border 1px solid rgb(207,214,224), radius 8px, padding 9px 14px 9px 14px, text rgb(26,35,48) 14px bold
- text "Review and discard" (e55): 146x32px, border 1px solid rgb(207,214,224), radius 8px, padding 7px 12px 7px 12px, text rgb(26,35,48) 13px regular
- text "Review and discard" (e66): 146x32px, border 1px solid rgb(207,214,224), radius 8px, padding 7px 12px 7px 12px, text rgb(26,35,48) 13px regular
- text "Confirm discard" (e76): 138x37px, background rgb(246,217,220), radius 8px, padding 9px 14px 9px 14px, text rgb(163,34,46) 14px bold
- text "Tasks" (e16): 191x37px, background rgb(242,238,223), border 1px solid rgb(217,213,196), radius 8px, padding 9px 10px 9px 10px, text rgb(26,35,48) 14px bold
- text "Plans" (e40): text rgb(51,65,79) 14px regular
- and 13 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Your writes" (p1) at 33,68, 115x26px
- text "Pending" (p2) at 58,128, 48x15px
- text "Move 'Renew car insurance' to Done" (p3) at 48,157, 250x18px
- text "Review and discard" (p4) at 65,199, 131x17px
- text "Acknowledged" (p5) at 58,273, 87x15px
- text "Add note to 'Office move checklist'" (p6) at 48,302, 240x18px
- text "Conflict" (p7) at 58,366, 47x15px
- text "Set due date for 'Quarterly budget review' to..." (p8) at 48,395, 288x39px
- text "Rejected" (p10) at 58,532, 52x15px
- text "Rename 'Garden plan' to 'Garden plan 2027'" (p11) at 48,561, 260x39px
- text "Discard it? It will not reach the Tracker." (p12) at 20,792, 265x18px
- text "Confirm discard" (p13) at 138,841, 114x18px
- text "Keep it" (p14) at 170,903, 50x18px
- button "Review and discard" (p4) at 48,185, 165x44px
- button "Confirm discard" (p13) at 20,826, 350x48px
- button "Keep it" (p14) at 20,888, 350x48px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Harness Hub" (e6)
- text "Home" (e11)
- text "Tasks" (e16)
- text "Reminders" (e21)
- text "Agents" (e26)
- text "Projects" (e30)
- text "Scheduled" (e35)
- text "Plans" (e40)
- text "Settings" (e45)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Your writes list: p1, p3, p6, p8, p11
- Discard confirmation panel: p12
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

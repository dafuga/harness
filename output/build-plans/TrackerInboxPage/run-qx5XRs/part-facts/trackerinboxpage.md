Contract rows, fixed by the build before you started (design element, kind, example value):
- e46 text "Needs you"
- e47 text "Live"
- e49 text "Synced 3 min ago"
- e52 text "Needs you"
- e52 button "Needs you"
- e53 text "3"
- e54 text "Reminders"
- e54 button "Reminders"
- e55 text "2"
- e56 text "All items"
- e56 button "All items"
- e57 text "14"
- e62 textbox "Search items by ID or title Search by ID or title"
- e65 text "Blocked - needs you"
- e66 text "3 need you"
- e71 text "Field Notes"
- e72 text "waiting 3h"
- e76 text "Should exports keep archived projects?"
- e78 text "Keep archived"
- e78 button "Keep archived"
- e79 text "Drop archived"
- e79 button "Drop archived"
- e85 text "Blocked"
- e86 text "Add offline cache to the survey form"
- e88 text "Field Notes"
- e89 text "FN-214"
- e90 text "Shaping"
- e96 text "Ledger App"
- e97 text "waiting 1d"
- e101 text "Which currency rounds the monthly total?"
- e103 text "Round to whole units"
- e103 button "Round to whole units"
- e104 text "Keep two decimals"
- e104 button "Keep two decimals"
- e3 text "Harness Hub"
- e7 text "Home"
- e10 text "Tasks"
- e14 text "Reminders"
- e18 text "Lists"
- e21 text "Agents"
- e25 text "Projects"
- e28 text "Scheduled"
- e32 text "Plans"
- e37 text "Settings"

Look, read from the approved design by script and judged by the shared tester:
- one box (e63) around the 17 rows from text "Blocked - needs you" (e65) to button "Keep two decimals" (e104)
- icon beside "Needs you Needs you 3 Reminders Reminders 2 A..." (e59): <svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>
- icon beside "waiting 3h waiting 3h" (e73) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.8"/><path d="M8 5v3.2l2 1.3"/></svg>
- icon beside "Field Notes waiting 3h waiting 3h Should expo..." (e80) and 2 more like it: <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8l1.8 1.8 3.2-3.6"/></svg>
- icon beside "Reminders Reminders" (e15): <svg viewBox="0 0 16 16"><path d="M4 11.5V7.5a4 4 0 0 1 8 0v4l1 1H3z"/><path d="M6.8 14.2h2.4"/></svg>
- icon beside "Lists Lists" (e19): <svg viewBox="0 0 16 16"><path d="M2.5 4h1M2.5 8h1M2.5 12h1M5.5 4h8M5.5 8h8M5.5 12h8"/></svg>
- icon beside "Agents Agents" (e22): <svg viewBox="0 0 16 16"><circle cx="8" cy="5.5" r="2.8"/><path d="M3 13.5c.8-2.4 2.8-3.5 5-3.5s4.2 1.1 5 3.5"/></svg>
- icon beside "Projects Projects" (e26): <svg viewBox="0 0 16 16"><path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.7H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>
- icon beside "Scheduled Scheduled" (e29): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v2.5M10.5 2v2.5"/></svg>
- icon beside "Plans Plans" (e33): <svg viewBox="0 0 16 16"><path d="M2.5 4 6 2.8l4 1.4 3.5-1.2v9.8L10 13.2 6 11.8l-3.5 1.2z"/><path d="M6 2.8v9M10 4.2v9"/></svg>
- icon beside "Settings Settings" (e38): <svg viewBox="0 0 16 16"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="6" cy="4" r="1.4"/><circle cx="10.5" cy="8" r="1.4"/><circle cx="5.5" cy="12" r="1.4"/></svg>
- 15px text: "Add offline cache to the surv...", "Harness Hub"
- 14px text: "Should exports keep archived ...", "Which currency rounds the mon...", "Home", "Tasks", "Reminders", "Lists" and 5 more
- 13px text: "Synced 3 min ago", "Keep archived", "Drop archived", "Round to whole units", "Keep two decimals"
- 12px text: "waiting 3h", "Field Notes", "Shaping", "waiting 1d"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Look not read by script: look was not read by script for t3, t8, t14, t20, t26, t29, e44, e45, e46, e47, t40, e48, e51, e52, t46, e53, e54, t49, e55, e56, t52, e57, e65, e66, e71, e85, e89, e96 (t3 is at 48,29 95x18 in the plan and at 48,29 95x19 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- text "Keep archived" (e78): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Drop archived" (e79): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Round to whole units" (e103): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Keep two decimals" (e104): 196x36px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Tasks" (e10): 203x38px, background rgb(236,237,238), radius 8px, padding 9px 12px 9px 12px, text rgb(13,26,38) 14px bold
- textbox "Search items by ID or title Search by ID or t..." (e62): 320x38px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 0px 12px 0px 36px
- text "Shaping" (e90): text rgb(86,96,106) 12px regular
- text "Field Notes" (e88): text rgb(86,96,106) 12px regular
- text "waiting 3h" (e72): text rgb(86,96,106) 12px regular
- text "waiting 1d" (e97): text rgb(86,96,106) 12px regular
- and 13 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-background) = #f2efe3
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-selected) = #ecedee

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Needs you" (p1) at 16,16, 123x29px
- text "Synced 3 min ago" (p2) at 16,49, 111x16px
- text "Live" (p3) at 337,33, 26x16px
- text "3" (p5) at 109,94, 8x15px
- text "Reminders" (p6) at 145,93, 72x17px
- text "2" (p7) at 230,94, 7x15px
- text "All items" (p8) at 272,93, 57x17px
- text "14" (p9) at 341,94, 13x15px
- text "Blocked - needs you" (p10) at 16,215, 159x20px
- text "3 need you" (p11) at 300,217, 64x15px
- text "Field Notes" (p12) at 31,267, 87x20px
- text "Keep archived" (p13) at 46,341, 103x19px
- text "Drop archived" (p14) at 46,393, 101x19px
- text "Blocked" (p15) at 40,468, 47x15px
- text "Add offline cache to the survey form" (p16) at 31,494, 281x20px
- text "FN-214" (p18) at 115,522, 45x16px
- text "Shaping" (p19) at 175,522, 50x16px
- text "Ledger App" (p20) at 31,580, 90x20px
- text "Round to whole units" (p21) at 46,654, 150x19px
- text "Keep two decimals" (p22) at 46,706, 135x19px
- text "Search by ID or title" (p23) at 59,139, 300x42px
- button "Needs you3" (p24) at 16,80, 115x44px
- button "Reminders2" (p25) at 137,80, 116x44px
- button "All items14" (p26) at 259,80, 115x44px
- textbox "Search items by ID or title" (p27) at 59,139, 300x42px
- button "Field Notes" (p12) at 31,266, 107x22px
- button "Keep archived" (p13) at 31,329, 328x44px
- button "Drop archived" (p14) at 31,381, 328x44px
- button "Blocked Add offline cache to the survey form ..." (p31) at 17,451, 356x102px
- button "Ledger App" (p20) at 31,579, 110x22px
- button "Round to whole units" (p21) at 31,642, 328x44px
- button "Keep two decimals" (p22) at 31,694, 328x44px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- textbox "Search items by ID or title Search by ID or t..." (e62)
- text "waiting 3h" (e72)
- text "Should exports keep archived projects?" (e76)
- text "waiting 1d" (e97)
- text "Which currency rounds the monthly total?" (e101)
- text "Harness Hub" (e3)
- text "Home" (e7)
- text "Tasks" (e10)
- text "Lists" (e18)
- text "Agents" (e21)
- text "Projects" (e25)
- text "Scheduled" (e28)
- text "Plans" (e32)
- text "Settings" (e37)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Inbox title row: p3
- Sync status line: p2
- Filter bar: p5, p6, p7, p8, p9
- Search field: p27
- Blocked group heading: p10, p11
- Blocked asks list: p12, p13, p14, p15, p16, p18, p19, p20, p21, p22
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

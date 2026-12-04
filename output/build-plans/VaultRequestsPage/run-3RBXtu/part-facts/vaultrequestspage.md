Contract rows, fixed by the build before you started (design element, kind, example value):
- e53 text "Brokers"
- e55 text "Atlas-Mac"
- e56 text "Online, checked 12s ago"
- e60 text "dcnuc3"
- e61 text "Online, checked 40s ago"
- e66 text "Pending requests"
- e69 text "Sign in to github.com"
- e70 text "Atlas-Mac, tracker item TRK-2041, needs a verification code"
- e71 text "42s"
- e74 text "Open AWS console"
- e75 text "dcnuc3, approval only"
- e76 text "180s"
- e79 text "Import 14 passwords from Chrome"
- e80 text "Waiting for confirmation"
- e81 text "95s"
- e84 text "Latest login · Atlas-Mac"
- e85 text "Latest login: github.com via Atlas-Mac, 2 min ago"
- e7 text "Home"
- e10 text "Tasks"
- e15 text "Reminders"
- e19 text "Agents"
- e24 text "Projects"
- e27 text "Scheduled"
- e31 text "Plans"
- e36 text "Settings"
- e43 text "Done"
- e43 button "Done"
- e44 text "Requests"
- e46 button "Refresh requests"

Look, read from the approved design by script and judged by the shared tester:
- text "Online, checked 12s ago" (e56): background var(--hx-color-chip-run)
- text "Online, checked 40s ago" (e61): background var(--hx-color-chip-run)
- one box (e51) around the 5 rows from text "Brokers" (e53) to text "Online, checked 40s ago" (e61)
- one box (e64) around the 10 rows from text "Pending requests" (e66) to text "95s" (e81)
- one box (e82) around the 2 rows from text "Latest login · Atlas-Mac" (e84) to text "Latest login: github.com via Atlas-Mac, 2 min..." (e85)
- icon beside "Online, checked 12s ago Online, checked 12s ago" (e57) and 1 more like it: <svg viewBox="0 0 6 6"><circle cx="3" cy="3" r="3"/></svg>; 6x6px; colour var(--hx-color-success-ink) = #0c6645
- icon beside "Home Home Tasks Tasks Reminders Reminders Age..." (e4): <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>; 10x10px; colour var(--hx-color-primary-fill) = #f3c33b
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="3" height="10" rx=".6"/><rect x="6.5" y="3" width="3" height="10" rx=".6"/><path d="M11.2 3.4l2.3.6-1.9 9.2-2.3-.6z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Reminders Reminders" (e16): <svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.3H3z"/><path d="M6.5 13.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Agents Agents" (e20): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 5V3"/><path d="M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Projects Projects" (e25): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Scheduled Scheduled" (e28): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Plans Plans" (e32): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4z"/><path d="M6.5 9h3M6.5 11.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Settings Settings" (e37): <svg viewBox="0 0 16 16"><path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.5"/><circle cx="10" cy="11" r="1.5"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Done Requests" (e47): <svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.5-3.5"/><path d="M13 2.5v3h-3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- 16px text: "Requests"
- 13px text: "Brokers", "Atlas-Mac", "dcnuc3", "Pending requests", "Sign in to github.com", "Open AWS console" and 11 more
- 12px text: "42s", "180s", "95s", "Latest login: github.com via ..."
- 11px text: "Online, checked 12s ago", "Online, checked 40s ago", "Atlas-Mac, tracker item TRK-2...", "dcnuc3, approval only", "Waiting for confirmation"
- button "Refresh requests" (e46): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Refresh requests" (e46): 32x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px
- text "Done" (e43): 59x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px, text rgb(13,26,38) 13px bold
- text "Online, checked 12s ago" (e56): 163x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px bold
- text "Online, checked 40s ago" (e61): 165x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px bold
- text "42s" (e71): text rgb(86,96,106) 12px regular
- text "95s" (e81): text rgb(86,96,106) 12px regular
- text "180s" (e76): text rgb(86,96,106) 12px regular
- text "dcnuc3" (e60): text rgb(13,26,38) 13px bold
- text "Brokers" (e53): text rgb(13,26,38) 13px bold
- text "Atlas-Mac" (e55): text rgb(13,26,38) 13px bold
- and 18 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- icon: var(--hx-color-success-ink) = #0c6645
- icon: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x700: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Done" (p1) at 16,19, 40x18px
- text "Requests" (p2) at 157,18, 76x20px
- text "Brokers" (p3) at 33,89, 60x18px
- text "Atlas-Mac" (p4) at 33,138, 73x18px
- text "Online, checked 12s ago" (p5) at 210,139, 147x16px
- text "dcnuc3" (p6) at 33,187, 54x18px
- text "Online, checked 40s ago" (p7) at 207,188, 150x16px
- text "Pending requests" (p8) at 33,253, 136x18px
- text "Sign in to github.com" (p9) at 33,300, 152x18px
- text "Atlas-Mac, tracker item TRK-2041, needs a ver..." (p10) at 33,323, 259x34px
- text "42s" (p11) at 334,320, 23x16px
- text "Open AWS console" (p12) at 33,383, 136x18px
- text "dcnuc3, approval only" (p13) at 33,407, 133x16px
- text "180s" (p14) at 326,395, 31x16px
- text "Import 14 passwords from Chrome" (p15) at 33,449, 248x18px
- text "Waiting for confirmation" (p16) at 33,473, 146x16px
- text "95s" (p17) at 334,461, 23x16px
- text "Latest login · Atlas-Mac" (p18) at 33,535, 183x18px
- text "Latest login: github.com via Atlas-Mac, 2 min..." (p19) at 33,583, 299x16px
- button "Done" (p1) at 8,6, 56x44px
- button "Refresh requests" (p21) at 338,6, 44x44px
- button "Sign in to github.com Atlas-Mac, tracker item..." (p22) at 17,288, 356x82px
- button "Open AWS console dcnuc3, approval only 180s" (p23) at 17,371, 356x65px
- button "Import 14 passwords from Chrome Waiting for c..." (p24) at 17,437, 356x65px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Home" (e7)
- text "Tasks" (e10)
- text "Reminders" (e15)
- text "Agents" (e19)
- text "Projects" (e24)
- text "Scheduled" (e27)
- text "Plans" (e31)
- text "Settings" (e36)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Brokers: p3, p4, p5, p6, p7
- Pending requests: p8, p9, p10, p11, p12, p13, p14, p15, p16, p17, p22, p23, p24
- Latest login: p18, p19
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

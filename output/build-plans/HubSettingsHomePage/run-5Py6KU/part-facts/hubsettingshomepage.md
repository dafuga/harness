Contract rows, fixed by the build before you started (design element, kind, example value):
- e44 text "Daniel Fugere"
- e46 text "Signed in with Google"
- e47 text "Sign out"
- e47 button "Sign out"
- e53 text "Projects"
- e58 text "Devices"
- e59 text "3 paired"
- e64 text "Vault"
- e65 text "2 requests waiting"
- e70 text "Needs you inbox"
- e75 text "Plans and schedule"
- e80 text "Agent settings"
- e85 text "Design options"
- e86 text "3 designs"
- e89 text "Download apps"
- e5 text "Harness Hub"
- e7 text "Home"
- e7 link "Home"
- e10 text "Tasks"
- e10 link "Tasks"
- e13 text "Reminders"
- e13 link "Reminders"
- e17 text "Agents"
- e17 link "Agents"
- e21 text "Projects"
- e21 link "Projects"
- e24 text "Scheduled"
- e24 link "Scheduled"
- e28 text "Plans"
- e28 link "Plans"
- e33 text "Settings"
- e33 link "Settings"

Look, read from the approved design by script and judged by the shared tester:
- one box (e42) around the 3 rows from text "Daniel Fugere" (e44) to button "Sign out" (e47)
- one box (e50) around the 11 rows from text "Projects" (e53) to text "Download apps" (e89)
- icon beside "Sign out Sign out" (e48): <svg viewBox="0 0 16 16"><path d="M9.5 3H13v10H9.5M6.5 5.5 4 8l2.5 2.5M4 8h6"/></svg>; 14x14px; colour var(--hx-color-text) = #0d1a26
- icon beside "Projects" (e54) and 6 more like it: <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><path d="M3 3h3v10H3zM10 3h3v10h-3z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Reminders Reminders" (e14): <svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3z"/><path d="M6.5 14h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Agents Agents" (e18): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 3v2M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Projects Projects" (e22): <svg viewBox="0 0 16 16"><path d="M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Scheduled Scheduled" (e25): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v3M10.5 2v3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Plans Plans" (e29): <svg viewBox="0 0 16 16"><path d="M4 2.5h5l3 3v8H4z"/><path d="M6.5 9h3M6.5 11.5h3"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Settings Settings" (e34): <svg viewBox="0 0 16 16"><path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.5"/><circle cx="10" cy="11" r="1.5"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 14px text: "Daniel Fugere", "Signed in with Google", "Projects", "Devices", "Vault", "Needs you inbox" and 5 more
- 13px text: "Sign out", "Home", "Tasks", "Reminders", "Agents", "Projects" and 3 more
- 12px text: "3 paired", "2 requests waiting", "3 designs"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Agent settings" (e80): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Download apps" (e89): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Needs you inbox" (e70): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Plans and schedule" (e75): 694x49px, border-top 1px solid rgb(207,214,224), square corners, padding 14px 20px 14px 20px, text rgb(13,26,38) 14px bold
- text "Sign out" (e47): 104x34px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "Settings" (e33): 195x34px, background rgb(228,232,237), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 13px bold
- text "3 paired" (e59): text rgb(86,96,106) 12px regular
- text "Projects" (e53): text rgb(13,26,38) 14px bold
- text "Devices" (e58): text rgb(13,26,38) 14px bold
- text "Harness Hub" (e5): text rgb(13,26,38) 14px bold
- and 13 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- icon: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)
- icon: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Settings" (p1) at 16,21, 100x30px
- text "Daniel Fugere" (p2) at 76,98, 104x18px
- text "Signed in with Google" (p3) at 76,121, 132x16px
- text "Projects" (p4) at 33,187, 63x18px
- text "Devices" (p5) at 33,237, 60x18px
- text "3 paired" (p6) at 33,260, 50x16px
- text "Vault" (p7) at 33,300, 39x18px
- text "2 requests waiting" (p8) at 33,323, 111x16px
- text "Needs you inbox" (p9) at 33,370, 125x18px
- text "Plans and schedule" (p10) at 33,426, 146x18px
- text "Agent settings" (p11) at 33,482, 111x18px
- text "Design options" (p12) at 33,531, 113x18px
- text "3 designs" (p13) at 33,554, 59x16px
- text "Download apps" (p14) at 33,601, 117x18px
- text "Sign out" (p15) at 178,677, 62x18px
- button "Projects" (p4) at 17,168, 356x56px
- button "Devices 3 paired" (p17) at 17,224, 356x63px
- button "Vault 2 requests waiting" (p18) at 17,287, 356x63px
- button "Needs you inbox" (p9) at 17,350, 356x56px
- button "Plans and schedule" (p10) at 17,406, 356x56px
- button "Agent settings" (p11) at 17,462, 356x56px
- button "Download apps" (p14) at 17,581, 356x56px
- button "Sign out" (p15) at 16,662, 358x48px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Harness Hub" (e5)
- text "Home" (e7)
- text "Tasks" (e10)
- text "Reminders" (e13)
- text "Agents" (e17)
- text "Scheduled" (e24)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Account card: p2, p3, p15
- Settings destinations list: p4, p5, p6, p7, p8, p9, p10, p11, p12, p13, p14, p17, p18
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e43 text "Invite someone"
- e43 button "Invite someone"
- e48 text "People"
- e49 text "All projects"
- e59 text "Daniel Fugere"
- e60 text "Signed in with Google"
- e61 text "Owner"
- e69 text "Maya Chen"
- e70 text "Joined 12 Nov"
- e71 text "Maintainer"
- e79 text "Luis Ortega"
- e80 text "Pending"
- e81 text "Invited 2 days ago"
- e82 text "Viewer"
- e4 text "Harness Hub"
- e7 text "Home"
- e10 text "Tasks"
- e13 text "Reminders"
- e17 text "Lists"
- e20 text "Agents"
- e24 text "Projects"
- e27 text "Scheduled"
- e31 text "Plans"
- e36 text "Settings"
- e42 text "Members of Harness"

Look, read from the approved design by script and judged by the shared tester:
- text "Invite someone" (e43): background var(--hx-color-primary-fill)
- button "Invite someone" (e43): background var(--hx-color-primary-fill), filled yellow (hue 44)
- one box (e46) around the 12 rows from text "People" (e48) to text "Viewer" (e82): 1112x277px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px
- a band (e1) behind the 10 rows from text "Harness Hub" (e4) to text "Settings" (e36): 232x640px, background rgb(242,245,250), border-right 1px solid rgb(210,214,220), square corners, padding 24px 16px 24px 16px
- a band (e52) behind the 3 rows from text "Daniel Fugere" (e59) to text "Owner" (e61): 1110x73px, border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px, no background of its own (rgb(242,245,250) behind it)
- a band (e62) behind the 3 rows from text "Maya Chen" (e69) to text "Maintainer" (e71): 1110x73px, border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px, no background of its own (rgb(242,245,250) behind it)
- a band (e72) behind the 4 rows from text "Luis Ortega" (e79) to text "Viewer" (e82): 1110x73px, border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px, no background of its own (rgb(242,245,250) behind it)
- icon beside "Invite someone Invite someone" (e44): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "All projects All projects" (e50): <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>; 16x16px; colour var(--hx-color-info-ink) = #1b5a99
- icon beside "Daniel Fugere Signed in with Google Owner" (e54) and 2 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a; on a tile (e53) of 40x40px, background var(--hx-color-surface-raised) = #e4e8ed, radius pill
- icon beside "Home Home" (e8): <svg viewBox="0 0 16 16"><path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Tasks Tasks" (e11): <svg viewBox="0 0 16 16"><path d="M3 4h10M3 8h10M3 12h6"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Reminders Reminders" (e14): <svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1H3z"/><path d="M6.5 13.5h3"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Lists Lists" (e18): <svg viewBox="0 0 16 16"><path d="M5 4h8M5 8h8M5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Agents Agents" (e21): <svg viewBox="0 0 16 16"><circle cx="8" cy="6" r="3"/><path d="M3 14a5 5 0 0 1 10 0"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Projects Projects" (e25): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Scheduled Scheduled" (e28): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Plans Plans" (e32): <svg viewBox="0 0 16 16"><rect x="3.5" y="2.5" width="9" height="11" rx="1.5"/><path d="M6 6h4M6 9h4"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Settings Settings" (e37): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/></svg>; 16x16px; colour var(--hx-color-text-supporting) = #3b4650
- 28px text: "Members of Harness"
- 17px text: "People"
- 15px text: "Daniel Fugere", "Maya Chen", "Luis Ortega", "Harness Hub"
- 14px text: "Invite someone", "All projects", "Home", "Tasks", "Reminders", "Lists" and 5 more
- 13px text: "Signed in with Google", "Owner", "Joined 12 Nov", "Maintainer", "Invited 2 days ago", "Viewer"
- 12px text: "Pending"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Pending" (e80): 64x19px, background rgb(253,243,228), radius pill, padding 2px 8px 2px 8px, text rgb(110,76,18) 12px, font-weight 600, letter-spacing normal, line-height normal
- text "Owner" (e61): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Maintainer" (e71): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Viewer" (e82): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Invite someone" (e43): 158x40px, background rgb(243,195,59), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Projects" (e24): 199x36px, background rgb(236,237,238), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "People" (e48): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height normal
- text "Maya Chen" (e69): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- text "Luis Ortega" (e79): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- text "Harness Hub" (e4): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- and 14 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-info-ink) = #1b5a99
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-warning-soft) = #fdf3e4 (board #fef5e8)
- text: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-selected) = #ecedee
- icon: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-info-ink) = #1b5a99
- icon: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x620: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Members of Harness" (p1) at 16,21, 195x23px: 20px, font-weight 700, letter-spacing normal, line-height 26px (1.3)
- text "Invite someone" (p2) at 56,71, 111x18px: 15px, font-weight 700, letter-spacing normal, line-height 20px (1.33)
- text "People" (p3) at 33,153, 53x18px: 16px, font-weight 700, letter-spacing normal, line-height 22px (1.38)
- text "All projects" (p4) at 281,153, 76x17px: 14px, font-weight 600, letter-spacing normal, line-height 20px (1.43)
- text "Daniel Fugere" (p5) at 85,206, 100x18px: 15px, font-weight 700, letter-spacing normal, line-height 20px (1.33)
- text "Signed in with Google" (p6) at 85,228, 132x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Owner" (p7) at 315,217, 42x16px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Maya Chen" (p8) at 85,279, 81x18px: 15px, font-weight 700, letter-spacing normal, line-height 20px (1.33)
- text "Joined 12 Nov" (p9) at 85,301, 85x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Maintainer" (p10) at 290,290, 67x16px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Luis Ortega" (p11) at 85,351, 85x18px: 15px, font-weight 700, letter-spacing normal, line-height 20px (1.33)
- text "Pending" (p12) at 187,352, 48x15px: 12px, font-weight 600, letter-spacing normal, line-height 18px (1.5)
- text "Invited 2 days ago" (p13) at 85,374, 110x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Viewer" (p14) at 314,362, 43x16px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- button "Invite someone" (p2) at 16,58, 167x44px
- button "All projects" (p4) at 273,140, 92x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Harness Hub" (e4)
- text "Home" (e7)
- text "Tasks" (e10)
- text "Reminders" (e13)
- text "Lists" (e17)
- text "Agents" (e20)
- text "Scheduled" (e27)
- text "Plans" (e31)
- text "Settings" (e36)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Invite someone button: p2
- Member row: p5, p6, p7, p8, p9, p10, p11, p12, p13, p14
- People list: p3, p4, p5, p6, p7, p8, p9, p10, p11, p12, p13, p14
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

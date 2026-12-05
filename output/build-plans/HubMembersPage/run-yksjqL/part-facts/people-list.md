Contract rows, fixed by the build before you started (design element, kind, example value):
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

Look, read from the approved design by script and judged by the shared tester:
- one box (e46) around the 12 rows from text "People" (e48) to text "Viewer" (e82)
- a band (e52) behind the 3 rows from text "Daniel Fugere" (e59) to text "Owner" (e61): 1110x73px, border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px, no background of its own (rgb(242,245,250) behind it)
- a band (e62) behind the 3 rows from text "Maya Chen" (e69) to text "Maintainer" (e71): 1110x73px, border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px, no background of its own (rgb(242,245,250) behind it)
- a band (e72) behind the 4 rows from text "Luis Ortega" (e79) to text "Viewer" (e82): 1110x73px, border-top 1px solid rgb(210,214,220), square corners, padding 16px 20px 16px 20px, no background of its own (rgb(242,245,250) behind it)
- icon beside "All projects All projects" (e50): <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>; 16x16px; colour var(--hx-color-info-ink) = #1b5a99
- icon beside "Daniel Fugere Signed in with Google Owner" (e54) and 2 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>; 20x20px; colour var(--hx-color-text-muted) = #56606a; on a tile (e53) of 40x40px, background var(--hx-color-surface-raised) = #e4e8ed, radius pill
- 17px text: "People"
- 15px text: "Daniel Fugere", "Maya Chen", "Luis Ortega"
- 14px text: "All projects"
- 13px text: "Signed in with Google", "Owner", "Joined 12 Nov", "Maintainer", "Invited 2 days ago", "Viewer"
- 12px text: "Pending"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e46): 1112x277px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px
- text "Pending" (e80): 64x19px, background rgb(253,243,228), radius pill, padding 2px 8px 2px 8px, text rgb(110,76,18) 12px, font-weight 600, letter-spacing normal, line-height normal
- text "Owner" (e61): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Maintainer" (e71): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Viewer" (e82): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "People" (e48): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height normal
- text "Maya Chen" (e69): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- text "Luis Ortega" (e79): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- text "All projects" (e49): text rgb(27,90,153) 14px, font-weight 500, letter-spacing normal, line-height normal
- text "Daniel Fugere" (e59): text rgb(13,26,38) 15px, font-weight 700, letter-spacing normal, line-height normal
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-info-ink) = #1b5a99
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-warning-soft) = #fdf3e4 (board #fef5e8)
- text: var(--hx-color-warning-ink) = #6e4c12
- icon: var(--hx-color-info-ink) = #1b5a99
- icon: var(--hx-color-text-muted) = #56606a

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x620: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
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
- button "All projects" (p4) at 273,140, 92x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

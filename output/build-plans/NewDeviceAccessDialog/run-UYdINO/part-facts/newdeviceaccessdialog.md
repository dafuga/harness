Contract rows, fixed by the build before you started (design element, kind, example value):
- e195 text "Account"
- e196 text "Personal account"
- e198 text "Name it gave itself"
- e199 text "harbor-mbp-2"
- e201 text "Platform"
- e202 text "macOS 26.1, MacBook Pro"
- e204 text "Requested"
- e205 text "23:58 from Lisbon, PT"
- e207 textbox "Type the code shown on the new device", placeholder "Type the code shown on the new device"
- e208 text "Only approve if you just signed in on that device."
- e210 text "Deny"
- e210 button "Deny"
- e218 text "Confirm with Touch ID"
- e192 text "Give this new device access?"

Look, read from the approved design by script and judged by the shared tester:
- text "Only approve if you just signed in on that de..." (e208): background var(--hx-color-primary-soft)
- text "Confirm with Touch ID" (e218): background var(--hx-color-primary)
- one box (e190) around the 13 rows from text "Give this new device access?" (e192) to text "Confirm with Touch ID" (e218): 600x443px, background rgb(242,245,250), border 1px solid rgb(201,196,172), radius 14px, padding 24px 24px 22px 24px
- one box (e193) around the 8 rows from text "Account" (e195) to text "23:58 from Lisbon, PT" (e205): 550x169px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 4px 16px 4px 16px
- one box (e206) around the 2 rows from textbox "Type the code shown on the new device" (e207) to text "Only approve if you just signed in on that de..." (e208): 550x104px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 14px 16px 14px 16px
- a band (e197) behind the 2 rows from text "Name it gave itself" (e198) to text "harbor-mbp-2" (e199): 516x40px, border-top 1px solid rgb(201,196,172), square corners, padding 11px 0px 11px 0px, no background of its own (rgb(241,238,222) behind it)
- a band (e200) behind the 2 rows from text "Platform" (e201) to text "macOS 26.1, MacBook Pro" (e202): 516x40px, border-top 1px solid rgb(201,196,172), square corners, padding 11px 0px 11px 0px, no background of its own (rgb(241,238,222) behind it)
- a band (e203) behind the 2 rows from text "Requested" (e204) to text "23:58 from Lisbon, PT" (e205): 516x40px, border-top 1px solid rgb(201,196,172), square corners, padding 11px 0px 11px 0px, no background of its own (rgb(241,238,222) behind it)
- icon beside "Confirm with Touch ID" (e212): 18x18px; colour var(--hx-color-primary-contrast) = #ffffff
- 20px text: "Give this new device access?"
- 14px text: "Personal account", "harbor-mbp-2", "macOS 26.1, MacBook Pro", "23:58 from Lisbon, PT", "Deny", "Confirm with Touch ID"
- 13px text: "Account", "Name it gave itself", "Platform", "Requested", "Only approve if you just sign..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Deny" (e210): 69x40px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 16px 0px 16px, text rgb(26,35,48) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Confirm with Touch ID" (e218): 209x40px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Only approve if you just signed in on that de..." (e208): 550x104px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 14px 16px 14px 16px, text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- textbox "Type the code shown on the new device" (e207): 516x46px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, placeholder rgb(86,96,106)
- text "Account" (e195): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Platform" (e201): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Requested" (e204): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "harbor-mbp-2" (e199): text rgb(26,35,48) 14px, font-weight 550, letter-spacing normal, line-height normal
- text "Name it gave itself" (e198): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Personal account" (e196): text rgb(26,35,48) 14px, font-weight 550, letter-spacing normal, line-height normal
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour. A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- placeholder: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- icon: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x780: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Give this new device access?" (p1) at 20,31, 279x24px: 21px, font-weight 700, letter-spacing -0.01em (-0.21px), line-height 26.3px (1.25)
- text "Account" (p2) at 31,100, 51x15px: 12.5px, font-weight 600, letter-spacing normal, line-height 17.5px (1.4)
- text "Personal account" (p3) at 31,120, 124x18px: 15px, font-weight 600, letter-spacing normal, line-height 21px (1.4)
- text "Name it gave itself" (p4) at 31,164, 113x15px: 12.5px, font-weight 600, letter-spacing normal, line-height 17.5px (1.4)
- text "harbor-mbp-2" (p5) at 31,183, 102x18px: 15px, font-weight 600, letter-spacing normal, line-height 21px (1.4)
- text "Platform" (p6) at 31,227, 53x15px: 12.5px, font-weight 600, letter-spacing normal, line-height 17.5px (1.4)
- text "macOS 26.1, MacBook Pro" (p7) at 31,247, 188x18px: 15px, font-weight 600, letter-spacing normal, line-height 21px (1.4)
- text "Requested" (p8) at 31,291, 65x15px: 12.5px, font-weight 600, letter-spacing normal, line-height 17.5px (1.4)
- text "23:58 from Lisbon, PT" (p9) at 31,310, 160x18px: 15px, font-weight 600, letter-spacing normal, line-height 21px (1.4)
- text "Type the code shown on the new device" (p10) at 31,372, 273x17px: 14px, font-weight 700, letter-spacing normal, line-height 19.6px (1.4)
- text "Only approve if you just signed in on that de..." (p11) at 31,460, 294x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Confirm with Face ID" (p12) at 131,662, 160x18px: 16px, font-weight 700, letter-spacing normal, line-height 22.4px (1.4)
- text "Deny" (p13) at 175,722, 40x18px: 16px, font-weight 700, letter-spacing normal, line-height 22.4px (1.4)
- dialog "Give this new device access?" (p1) at 0,0, 390x780px
- textbox "Type the code shown on the new device" (p15) at 32,400, 326x50px
- button "Confirm with Face ID" (p12) at 16,646, 358x50px
- button "Deny" (p13) at 16,706, 358x50px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Confirm with Touch ID" (e218)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Request details: p2, p3, p4, p5, p6, p7, p8, p9
- Approval code entry: p10, p11, p15
- Approval actions: p13
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

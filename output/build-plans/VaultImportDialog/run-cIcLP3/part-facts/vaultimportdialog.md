Contract rows, fixed by the build before you started (design element, kind, example value):
- e11 text "Import"
- e14 text "Broker"
- e15 text "Studio Mac"
- e17 text "Source"
- e18 text "Grok Bot"
- e20 text "Entries"
- e21 text "1"
- e23 text "Time left"
- e24 text "42s"
- e26 text "Services"
- e29 text "Service name"
- e30 text "example.com"
- e32 text "Import with Face ID"
- e32 button "Import with Face ID"
- e33 text "Deny"
- e33 button "Deny"
- e5 text "Password import request"
- e6 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- text "Import with Face ID" (e32): background var(--hx-color-primary)
- button "Import with Face ID" (e32): background var(--hx-color-primary), filled yellow (hue 42)
- one box (e3) around the 16 rows from text "Password import request" (e5) to button "Deny" (e33)
- one box (e12) around the 8 rows from text "Broker" (e14) to text "42s" (e24)
- one box (e27) around the 2 rows from text "Service name" (e29) to text "example.com" (e30)
- icon beside "Password import request" (e7): <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>
- 18px text: "Password import request"
- 15px text: "Import with Face ID", "Deny"
- 14px text: "Broker", "Studio Mac", "Source", "Grok Bot", "Entries", "1" and 4 more
- 12px text: "Import", "Services"
- button "Close" (e6): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Close" (e6): 32x32px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Password import request" (e5): 519x69px, border-bottom 1px solid rgb(207,214,224), square corners, padding 18px 24px 18px 24px, text rgb(26,35,48) 18px bold
- text "Import with Face ID" (e32): 471x46px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 10px, padding 12px 16px 12px 16px, text rgb(255,255,255) 15px bold
- text "Deny" (e33): 471x46px, background rgb(250,252,254), border 1px solid rgb(222,180,183), radius 10px, padding 12px 16px 12px 16px, text rgb(161,24,31) 15px bold
- text "1" (e21): text rgb(26,35,48) 14px bold
- text "42s" (e24): text rgb(26,35,48) 14px bold
- text "Broker" (e14): text rgb(86,96,106) 14px regular
- text "Source" (e17): text rgb(86,96,106) 14px regular
- text "Entries" (e20): text rgb(86,96,106) 14px regular
- text "Time left" (e23): text rgb(86,96,106) 14px regular
- and 6 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-error-line) = #deb4b7 (board #e8a0a3)
- text: var(--hx-color-error-ink) = #a1181f
- border: var(--hx-color-surface-card-line) = #cfd6e0

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Password import request" (p1) at 69,71, 213x23px
- text "Import" (p2) at 21,128, 55x18px
- text "Broker" (p3) at 32,170, 44x19px
- text "Studio Mac" (p4) at 281,170, 77x19px
- text "Source" (p5) at 32,218, 45x19px
- text "Grok Bot on the box" (p6) at 219,218, 139x19px
- text "Entries" (p7) at 32,266, 46x19px
- text "1" (p8) at 350,266, 8x19px
- text "Time left" (p9) at 32,314, 57x19px
- text "42s" (p10) at 335,314, 23x19px
- text "Services" (p11) at 21,366, 63x18px
- text "Service name" (p12) at 32,408, 88x19px
- text "github.com" (p13) at 278,408, 80x19px
- text "Import with Face ID" (p14) at 130,479, 158x22px
- text "Deny" (p15) at 175,537, 40x22px
- button "Close" (p16) at 17,60, 44x44px
- button "Import with Face ID" (p14) at 17,466, 356x48px
- button "Deny" (p15) at 17,524, 356x48px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "example.com" (e30)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Import summary: p2, p3, p4, p5, p7, p8, p9, p10
- Services: p11, p12
- Request actions: p14, p15
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

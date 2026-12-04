Contract rows, fixed by the build before you started (design element, kind, example value):
- e41 text "Request"
- e44 text "Broker"
- e45 text "Atlas-Mac"
- e47 text "Service"
- e48 text "github.com"
- e50 text "Action"
- e51 text "Sign in"
- e53 text "Account"
- e54 text "daniel@github"
- e55 text "Comes from the vault item 'GitHub'."
- e57 text "Tracker item"
- e58 text "TRK-2041"
- e60 text "Session"
- e61 text "s-7f3a"
- e62 text "Push the design branch for Harness UI Work"
- e63 text "Verification code only · No password is sent"
- e65 text "Time left"
- e66 text "42s"
- e68 text "Session key fingerprint"
- e69 text "SHA256:4f:9a:1c:7e:22:b0"
- e70 text "Command details"
- e70 button "Command details"
- e74 text "git"
- e75 text "push"
- e76 text "origin"
- e77 text "design/j8xn9q-missing-screens"
- e80 text "Directory"
- e81 text "/home/harness/projects/harness"
- e83 text "Linux UID"
- e84 text "1001"
- e86 text "Required verification code"
- e87 textbox "One-time code"
- e89 text "Approve with Touch ID"
- e89 button "Approve with Touch ID"
- e92 text "Deny"
- e92 button "Deny"
- e36 text "Review request"
- e37 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- text "42s" (e66): background var(--hx-color-chip-rec)
- text "Approve with Touch ID" (e89): background var(--hx-color-primary-fill)
- button "Approve with Touch ID" (e89): background var(--hx-color-primary-fill), filled yellow (hue 44)
- one box (e34) around the 35 rows from text "Review request" (e36) to button "Deny" (e92)
- one box (e73) around the 8 rows from text "git" (e74) to text "1001" (e84)
- icon beside "Command details Command details" (e71): <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Approve with Touch ID Approve with Touch ID" (e90): <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Review request" (e38): <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 20px text: "Review request"
- 14px text: "Atlas-Mac", "github.com", "Sign in", "daniel@github", "TRK-2041", "s-7f3a" and 6 more
- 13px text: "Request", "Session key fingerprint", "SHA256:4f:9a:1c:7e:22:b0", "git", "push", "origin" and 3 more
- 12px text: "Broker", "Service", "Action", "Account", "Comes from the vault item 'Gi...", "Tracker item" and 5 more
- button "Close" (e37): its box is drawn 36x36px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "42s" (e66): 46x21px, background rgb(236,223,180), radius pill, padding 2px 10px 2px 10px, text rgb(110,76,18) 14px bold
- button "Close" (e37): 36x36px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px
- text "Deny" (e92): 77x44px, background rgb(242,245,250), border 1px solid rgb(222,180,183), radius 8px, padding 0px 20px 0px 20px, text rgb(161,24,31) 14px bold
- text "SHA256:4f:9a:1c:7e:22:b0" (e69): 630x37px, background rgb(242,239,227), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px, text rgb(13,26,38) 13px regular
- text "Approve with Touch ID" (e89): 541x44px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 8px, padding 0px 20px 0px 20px, text rgb(13,26,38) 14px bold
- text "Command details" (e70): 630x39px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px, text rgb(13,26,38) 14px bold
- text "Push the design branch for Harness UI Work" (e62): 630x43px, background rgb(242,239,227), border 1px solid rgb(207,214,224), radius 8px, padding 12px 12px 12px 12px, text rgb(51,65,79) 14px regular
- textbox "One-time code" (e87): 630x44px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 8px, padding 0px 12px 0px 12px
- text "Time left" (e65): text rgb(86,96,106) 12px regular
- text "Linux UID" (e83): text rgb(86,96,106) 12px regular
- and 25 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- text: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-line-strong) = #e2c262
- border: var(--hx-color-error-line) = #deb4b7 (board #e8a0a3)
- text: var(--hx-color-error-ink) = #a1181f
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Review request" (p1) at 16,39, 144x23px
- text "Request" (p2) at 33,101, 60x18px
- text "Broker" (p3) at 33,135, 42x17px
- text "Atlas-Mac" (p4) at 288,135, 69x17px
- text "Service" (p5) at 33,175, 48x17px
- text "github.com" (p6) at 281,175, 76x17px
- text "Action" (p7) at 33,215, 41x17px
- text "Sign in" (p8) at 311,215, 46x17px
- text "Account" (p9) at 33,255, 53x17px
- text "daniel@github" (p10) at 260,255, 97x17px
- text "Comes from the vault item 'GitHub'." (p11) at 155,276, 202x15px
- text "Tracker item" (p12) at 33,312, 80x17px
- text "TRK-2041" (p13) at 290,312, 67x17px
- text "Session" (p14) at 33,352, 50x17px
- text "s-7f3a" (p15) at 312,352, 45x17px
- text "Push the design branch for Harness UI Work" (p16) at 33,392, 316x18px
- text "Verification code only · No password is sent" (p17) at 33,430, 264x16px
- text "Time left" (p18) at 33,458, 57x17px
- text "42s" (p19) at 331,458, 26x17px
- text "Session key fingerprint" (p20) at 33,530, 169x18px
- text "SHA256:4f:9a:1c:7e:22:b0" (p21) at 33,557, 202x16px
- text "Command details" (p22) at 33,597, 118x17px
- text "git" (p23) at 46,644, 23x15px
- text "push" (p24) at 46,664, 31x15px
- text "origin" (p25) at 46,684, 47x15px
- text "design/j8xn9q-missing-screens" (p26) at 46,704, 227x15px
- text "Directory" (p27) at 33,744, 60x17px
- text "/home/harness/projects/harness" (p28) at 33,767, 235x15px
- text "Linux UID" (p29) at 33,805, 62x17px
- text "1001" (p30) at 325,805, 32x17px
- text "Required verification code" (p31) at 33,877, 192x18px
- text "One-time code" (p32) at 33,907, 94x16px
- text "Approve with Face ID" (p33) at 113,1025, 164x18px
- text "Deny" (p34) at 176,1082, 38x18px
- dialog "Review request" (p1) at 0,0, 390x1139px
- button "Close" (p36) at 330,29, 44x44px
- button "Command details" (p22) at 33,583, 324x44px
- textbox "One-time code" (p38) at 34,931, 322x46px
- button "Approve with Face ID" (p33) at 16,1009, 358x50px
- button "Deny" (p34) at 16,1067, 358x48px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Approve with Touch ID" (e89)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Request details: p2, p3, p4, p5, p6, p7, p8, p9, p10, p11, p12, p13, p14, p15, p16, p17
- Time left: p18, p19
- Session key fingerprint: p20, p21
- Command details: p22, p23, p24, p25, p26, p27, p28, p29, p30
- Required verification code: p31, p32, p38
- Approval actions: p34
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

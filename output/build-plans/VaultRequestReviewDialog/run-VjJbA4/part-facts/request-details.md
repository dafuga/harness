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

Look, read from the approved design by script and judged by the shared tester:
- 14px text: "Atlas-Mac", "github.com", "Sign in", "daniel@github", "TRK-2041", "s-7f3a" and 1 more
- 13px text: "Request"
- 12px text: "Broker", "Service", "Action", "Account", "Comes from the vault item 'Gi...", "Tracker item" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Push the design branch for Harness UI Work" (e62): 630x43px, background rgb(242,239,227), border 1px solid rgb(207,214,224), radius 8px, padding 12px 12px 12px 12px, text rgb(51,65,79) 14px regular
- text "Broker" (e44): text rgb(86,96,106) 12px regular
- text "Service" (e47): text rgb(86,96,106) 12px regular
- text "Action" (e50): text rgb(86,96,106) 12px regular
- text "Account" (e53): text rgb(86,96,106) 12px regular
- text "Comes from the vault item 'GitHub'." (e55): text rgb(86,96,106) 12px regular
- text "Tracker item" (e57): text rgb(86,96,106) 12px regular
- text "Session" (e60): text rgb(86,96,106) 12px regular
- text "Atlas-Mac" (e45): text rgb(13,26,38) 14px bold
- text "github.com" (e48): text rgb(13,26,38) 14px bold
- and 6 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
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
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

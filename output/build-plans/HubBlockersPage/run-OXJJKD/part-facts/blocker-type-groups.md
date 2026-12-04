Contract rows, fixed by the build before you started (design element, kind, example value):
- e22 text "Your decision · 2"
- e25 text "Approve the notification service spec"
- e26 text "Notes Coder · Needs you · 46m"
- e29 text "Choose the canvas opening layout"
- e30 text "Harness Coder · Needs you · 2h"
- e32 text "Payment / cost · 1"
- e35 text "Allow up to $5 of live checkout tests"
- e36 text "Shop Coder · Needs you · 12m"
- e38 text "Credential / access · 1"
- e41 text "Add a script-only sign-in for the payment dashboard"
- e42 text "2 duplicates merged"
- e43 text "Shop Coder · Orchestrator · 1d"
- e45 text "Waiting on another item · 2"
- e48 text "Blocked, waiting on “Secret-safe sign-in”: create the live webhook"
- e49 text "Shop Coder · Waits on item · 2d"
- e52 text "Blocked, waiting on “Blockers API”: build the iPhone view"
- e53 text "Rechecking"
- e54 text "Harness Coder · Waits on item · 5h"
- e56 text "External person · 1"
- e59 text "Wait for the vendor to enable test mode"
- e60 text "Shop Coder · Owner · 3d"
- e62 text "Technical · 1"
- e65 text "Repair the failing browser test on main"
- e66 text "3 duplicates merged"
- e67 text "Harness Coder · Orchestrator · 4h"

Look, read from the approved design by script and judged by the shared tester:
- text "2 duplicates merged" (e42): background var(--hx-color-info-soft)
- text "Rechecking" (e53): background var(--hx-color-chip-rec)
- text "3 duplicates merged" (e66): background var(--hx-color-info-soft)
- one box (e21) around the 5 rows from text "Your decision · 2" (e22) to text "Harness Coder · Needs you · 2h" (e30)
- one box (e31) around the 3 rows from text "Payment / cost · 1" (e32) to text "Shop Coder · Needs you · 12m" (e36)
- one box (e37) around the 4 rows from text "Credential / access · 1" (e38) to text "Shop Coder · Orchestrator · 1d" (e43)
- one box (e44) around the 6 rows from text "Waiting on another item · 2" (e45) to text "Harness Coder · Waits on item · 5h" (e54)
- one box (e55) around the 3 rows from text "External person · 1" (e56) to text "Shop Coder · Owner · 3d" (e60)
- one box (e61) around the 4 rows from text "Technical · 1" (e62) to text "Harness Coder · Orchestrator · 4h" (e67)
- 14px text: "Your decision · 2", "Approve the notification serv...", "Choose the canvas opening layout", "Payment / cost · 1", "Allow up to $5 of live checko...", "Credential / access · 1" and 8 more
- 12px text: "Notes Coder · Needs you · 46m", "Harness Coder · Needs you · 2h", "Shop Coder · Needs you · 12m", "Shop Coder · Orchestrator · 1d", "Shop Coder · Waits on item · 2d", "Harness Coder · Waits on item..." and 2 more
- 11px text: "2 duplicates merged", "Rechecking", "3 duplicates merged"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Rechecking" (e53): 89x22px, background rgb(236,223,180), border 1px solid rgb(232,154,44), radius pill, padding 2px 8px 2px 8px, text rgb(110,76,18) 11px bold
- text "3 duplicates merged" (e66): 145x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 2px 8px 2px 8px, text rgb(27,90,153) 11px bold
- text "2 duplicates merged" (e42): 145x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 2px 8px 2px 8px, text rgb(27,90,153) 11px bold
- text "Your decision · 2" (e22): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "Payment / cost · 1" (e32): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "Credential / access · 1" (e38): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "Waiting on another item · 2" (e45): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "External person · 1" (e56): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "Technical · 1" (e62): 634x45px, border-bottom 1px solid rgb(207,214,224), square corners, padding 12px 16px 12px 16px, text rgb(13,26,38) 14px bold
- text "Choose the canvas opening layout" (e29): text rgb(13,26,38) 14px bold
- and 15 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- border: var(--hx-color-info-line) = #b6c8db (board #9cc2e8)
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- border #e89a2c: no theme token has this value
- text: var(--hx-color-warning-ink) = #6e4c12

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Your decision · 2" (p11) at 51,273, 149x19px
- text "Approve the notification service spec" (p12) at 33,320, 272x38px
- text "Choose the canvas opening layout" (p16) at 33,407, 290x18px
- text "Harness Coder ·" (p17) at 33,431, 108x15px
- text "Payment / cost · 1" (p20) at 51,488, 162x19px
- text "Allow up to $5 of live checkout tests" (p21) at 33,535, 261x38px
- text "Shop Coder ·" (p22) at 33,579, 88x15px
- text "Credential / access · 1" (p25) at 51,636, 199x19px
- text "Add a script-only sign-in for the payment das..." (p26) at 33,683, 270x38px
- text "2 duplicates merged" (p27) at 41,732, 139x14px
- text "Shop Coder · Orchestrator · 1d" (p28) at 33,755, 199x15px
- text "Waiting on another item · 2" (p29) at 51,812, 248x19px
- text "Blocked, waiting on “Secret-safe sign-in”: cr..." (p30) at 33,859, 283x38px
- text "Shop Coder · Waits on item · 2d" (p31) at 33,903, 206x15px
- text "Blocked, waiting on “Blockers API”: build the..." (p32) at 33,946, 253x38px
- text "Rechecking" (p33) at 41,995, 78x14px
- text "Harness Coder · Waits on item · 5h" (p34) at 33,1018, 226x15px
- text "External person · 1" (p35) at 51,1075, 171x19px
- text "Wait for the vendor to enable test mode" (p36) at 33,1122, 289x38px
- text "Shop Coder · Owner · 3d" (p37) at 33,1166, 159x15px
- text "Technical · 1" (p38) at 51,1223, 112x19px
- text "Repair the failing browser test on main" (p39) at 33,1270, 286x38px
- text "3 duplicates merged" (p40) at 41,1319, 139x14px
- text "Harness Coder · Orchestrator · 4h" (p41) at 33,1342, 219x15px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Notes Coder · Needs you · 46m" (e26)
- text "Harness Coder · Needs you · 2h" (e30)
- text "Shop Coder · Needs you · 12m" (e36)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e4 text "Enter this code on your iPhone or Mac"
- e5 text "Personal account"
- e7 text "482 913"
- e13 text "Waiting for approval from a trusted device…"
- e14 text "Code expires in 4:32"
- e15 text "Get a new code"
- e15 button "Get a new code"
- e16 text "Open Harness on a device you already use; it will ask you to type this code."
- e18 text "This device"
- e19 text "harbor-mbp-2 (MacBook Pro, macOS)"

Look, read from the approved design by script and judged by the shared tester:
- one box (e3) around the 9 rows from text "Enter this code on your iPhone or Mac" (e4) to text "harbor-mbp-2 (MacBook Pro, macOS)" (e19)
- icon beside "Waiting for approval from a trusted device…" (e11): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="40 20"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00
- 64px text: "482 913"
- 26px text: "Enter this code on your iPhon..."
- 14px text: "Personal account", "Waiting for approval from a t...", "Code expires in 4:32", "Get a new code", "Open Harness on a device you ..."
- 13px text: "This device", "harbor-mbp-2 (MacBook Pro, ma..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Get a new code" (e15): 146x40px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 8px, padding 12px 20px 12px 20px, text rgb(13,26,38) 14px bold
- text "482 913" (e7): 638x118px, background rgb(228,232,237), radius 12px, padding 24px 16px 24px 16px, text rgb(13,26,38) 64px bold
- text "This device" (e18): text rgb(86,96,106) 13px regular
- text "Personal account" (e5): text rgb(86,96,106) 14px regular
- text "Code expires in 4:32" (e14): text rgb(13,26,38) 14px bold
- text "harbor-mbp-2 (MacBook Pro, macOS)" (e19): text rgb(51,65,79) 13px bold
- text "Waiting for approval from a trusted device…" (e13): text rgb(51,65,79) 14px regular
- text "Open Harness on a device you already use; it ..." (e16): text rgb(86,96,106) 14px regular
- text "Enter this code on your iPhone or Mac" (e4): text rgb(13,26,38) 26px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- icon: var(--hx-color-primary-ink) = #6b4a00

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Enter this code on your iPhone or Mac" (p1) at 20,72, 292x67px
- text "Personal account" (p2) at 20,148, 118x18px
- text "482 913" (p3) at 80,223, 230x61px
- text "Waiting for approval from a trusted device…" (p4) at 48,332, 299x18px
- text "Code expires in 4:32" (p5) at 48,359, 133x17px
- text "Get a new code" (p6) at 137,417, 116x18px
- text "Open Harness on a device you already use; it ..." (p7) at 20,476, 341x38px
- text "This device" (p8) at 37,663, 69x16px
- text "harbor-mbp-2 (MacBook Pro, macOS)" (p9) at 37,685, 272x18px
- button "Get a new code" (p6) at 20,402, 350x48px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Page heading and account: p1, p2
- Pairing code: p3
- Approval status and expiry: p4, p5
- Get new code action: p6
- Pairing instructions: p7
- Requesting device: p8, p9
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

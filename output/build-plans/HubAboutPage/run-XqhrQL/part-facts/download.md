Contract rows, fixed by the build before you started (design element, kind, example value):
- e122 text "DOWNLOAD"
- e123 text "Get Harness on your Mac"
- e124 text "The desktop app opens your projects, runs loops with your coding agents and keeps shared projects in sync with this Hub."
- e126 text "Mac app coming soon"
- e126 button "Mac app coming soon"
- e127 text "iPhone app · Coming soon"
- e128 text "The Mac build is being prepared and will be posted here."

Look, read from the approved design by script and judged by the shared tester:
- text "iPhone app · Coming soon" (e127): background var(--hx-color-info-soft)
- one box (e121) around the 6 rows from text "DOWNLOAD" (e122) to text "The Mac build is being prepared and will be p..." (e128)
- 30px text: "Get Harness on your Mac"
- 14px text: "DOWNLOAD", "The desktop app opens your pr...", "Mac app coming soon", "The Mac build is being prepar..."
- 12px text: "iPhone app · Coming soon"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "iPhone app · Coming soon" (e127): 171x22px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Mac app coming soon" (e126): 179x36px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 6px, padding 0px 16px 0px 16px, text rgb(86,96,106) 14px regular
- text "DOWNLOAD" (e122): text rgb(51,65,79) 14px bold
- text "The Mac build is being prepared and will be p..." (e128): text rgb(51,65,79) 14px regular
- text "Get Harness on your Mac" (e123): text rgb(13,26,38) 30px bold
- text "The desktop app opens your projects, runs loo..." (e124): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- text: var(--hx-color-info-ink) = #1b5a99

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Get Harness on your Mac" (p44) at 29,1756, 230x22px
- text "The desktop app opens your projects, runs loo..." (p45) at 29,1793, 326x52px
- text "The Mac build is being prepared and will be p..." (p47) at 29,1917, 320x15px
- text "iPhone app · Coming soon" (p48) at 38,1948, 144x13px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

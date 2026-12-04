Contract rows, fixed by the build before you started (design element, kind, example value):
- e64 text "FOR PEOPLE WHO BUILD SOFTWARE WITH CODING AGENTS"
- e65 text "Build with agents."
- e66 text "Ship what you can prove."
- e67 text "Harness gives every project a clear shape (small focused files, generators and specs) and runs each change as a loop: a failing test first,"
- e69 text "Log in"
- e69 link "Log in"
- e70 text "Mac app coming soon"
- e70 button "Mac app coming soon"
- e71 text "Mac app · Shared projects in any browser · iPhone app coming soon"

Look, read from the approved design by script and judged by the shared tester:
- text "Ship what you can prove." (e66): background var(--hx-color-primary-tint)
- text "Log in" (e69): background var(--hx-color-primary-fill)
- link "Log in" (e69): background var(--hx-color-primary-fill), filled yellow (hue 44)
- e66, about 470x105px: painted yellow (hue 46)
- 46px text: "Build with agents.", "Ship what you can prove."
- 17px text: "Harness gives every project a..."
- 14px text: "Log in", "Mac app coming soon"
- 13px text: "Mac app · Shared projects in ..."
- 12px text: "FOR PEOPLE WHO BUILD SOFTWARE..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Log in" (e69): 75x36px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 6px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px bold
- text "Mac app coming soon" (e70): 179x36px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 6px, padding 0px 16px 0px 16px, text rgb(86,96,106) 14px regular
- text "Ship what you can prove." (e66): 470x105px, background rgb(251,235,188), radius 6px, padding 0px 6px 0px 6px, text rgb(107,74,0) 46px bold
- text "FOR PEOPLE WHO BUILD SOFTWARE WITH CODING AGENTS" (e64): text rgb(107,74,0) 12px bold
- text "Mac app · Shared projects in any browser · iP..." (e71): text rgb(86,96,106) 13px regular
- text "Build with agents." (e65): text rgb(13,26,38) 46px bold
- text "Harness gives every project a clear shape (sm..." (e67): text rgb(51,65,79) 17px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-line-strong) = #e2c262
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "FOR PEOPLE WHO BUILD SOFTWARE WITH CODING AGENTS" (p5) at 29,120, 324x27px
- text "Build with agents." (p6) at 29,155, 220x30px
- text "Ship what you can prove." (p7) at 33,155, 275x60px
- text "Mac app · Shared projects in any browser · iP..." (p11) at 29,388, 307x32px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

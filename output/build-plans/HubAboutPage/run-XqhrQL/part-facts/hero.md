Contract rows, fixed by the build before you started (design element, kind, example value):
- e64 text "FOR PEOPLE WHO BUILD SOFTWARE WITH CODING AGENTS"
- e65 text "Build with agents. Ship what you can prove."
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
- 46px text: "Build with agents. Ship what ...", "Ship what you can prove."
- 17px text: "Harness gives every project a..."
- 14px text: "Log in", "Mac app coming soon"
- 13px text: "Mac app · Shared projects in ..."
- 12px text: "FOR PEOPLE WHO BUILD SOFTWARE..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Log in" (e69): 75x36px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 6px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 21px (1.5)
- text "Mac app coming soon" (e70): 179x36px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 6px, padding 0px 16px 0px 16px, text rgb(86,96,106) 14px, font-weight 500, letter-spacing normal, line-height 21px (1.5)
- text "Ship what you can prove." (e66): 470x105px, background rgb(251,235,188), radius 6px, padding 0px 6px 0px 6px, wraps onto 2 lines with each of its 2 line fragments drawn whole (box-decoration-break: clone, and -webkit-box-decoration-break: clone): radius 6px and padding 0px 6px 0px 6px on every fragment, text rgb(107,74,0) 46px, font-weight 700, letter-spacing -0.02em (-0.92px), line-height 50.6px (1.1)
- text "FOR PEOPLE WHO BUILD SOFTWARE WITH CODING AGENTS" (e64): text rgb(107,74,0) 12px, font-weight 600, letter-spacing 0.08em (0.96px), line-height 18px (1.5)
- text "Mac app · Shared projects in any browser · iP..." (e71): text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 19.5px (1.5)
- text "Build with agents. Ship what you can prove." (e65): text rgb(13,26,38) 46px, font-weight 700, letter-spacing -0.02em (-0.92px), line-height 50.6px (1.1)
- text "Harness gives every project a clear shape (sm..." (e67): text rgb(51,65,79) 17px, font-weight 400, letter-spacing normal, line-height 27.2px (1.6)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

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
- text "FOR PEOPLE WHO BUILD SOFTWARE WITH CODING AGENTS" (p5) at 29,120, 324x27px: 11px, font-weight 700, letter-spacing 0.08em (0.88px), line-height 14px (1.27)
- text "Build with agents." (p6) at 29,155, 220x30px: 26px, font-weight 800, letter-spacing -0.01em (-0.26px), line-height 29.9px (1.15)
- text "Ship what you can prove." (p7) at 33,155, 275x60px: 26px, font-weight 800, letter-spacing -0.01em (-0.26px), line-height 29.9px (1.15), wraps onto 2 lines with each of its 2 line fragments drawn whole (box-decoration-break: clone, and -webkit-box-decoration-break: clone): radius 6px and padding 0px 4px 0px 4px on every fragment
- text "Mac app · Shared projects in any browser · iP..." (p11) at 29,388, 307x32px: 12px, font-weight 400, letter-spacing normal, line-height 17.4px (1.45)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

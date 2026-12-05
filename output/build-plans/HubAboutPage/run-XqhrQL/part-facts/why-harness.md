Contract rows, fixed by the build before you started (design element, kind, example value):
- e105 text "WHY HARNESS"
- e106 text "Built for people and agents working together"
- e109 text "One structure agents can follow"
- e110 text "Generators, specs and audit limits keep files small and predictable, so an agent reads the project the way you do."
- e112 text "Proof, not promises"
- e113 text "Loops keep the failing run, the repair and the passing run, with fresh screenshots for every UI change."
- e115 text "Shared with your team"
- e116 text "Invite readers, commenters and writers. Everyone browses the same pages, components and history."
- e118 text "On your Mac and in the browser"
- e119 text "The Mac app runs your local projects with your agents. Shared projects open in any browser, with iPhone next."

Look, read from the approved design by script and judged by the shared tester:
- one box (e108) around the 2 rows from text "One structure agents can follow" (e109) to text "Generators, specs and audit limits keep files..." (e110): 562x123px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 22px 22px 22px 22px
- one box (e111) around the 2 rows from text "Proof, not promises" (e112) to text "Loops keep the failing run, the repair and th..." (e113): 562x123px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 22px 22px 22px 22px
- one box (e114) around the 2 rows from text "Shared with your team" (e115) to text "Invite readers, commenters and writers. Every..." (e116): 562x123px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 22px 22px 22px 22px
- one box (e117) around the 2 rows from text "On your Mac and in the browser" (e118) to text "The Mac app runs your local projects with you..." (e119): 562x123px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px, padding 22px 22px 22px 22px
- 30px text: "Built for people and agents w..."
- 17px text: "One structure agents can follow", "Proof, not promises", "Shared with your team", "On your Mac and in the browser"
- 14px text: "Generators, specs and audit l...", "Loops keep the failing run, t...", "Invite readers, commenters an...", "The Mac app runs your local p..."
- 12px text: "WHY HARNESS"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone.

Style, read from the approved design by script and judged by the shared tester:
- text "One structure agents can follow" (e109): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height 22.1px (1.3)
- text "Proof, not promises" (e112): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height 22.1px (1.3)
- text "Shared with your team" (e115): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height 22.1px (1.3)
- text "On your Mac and in the browser" (e118): text rgb(13,26,38) 17px, font-weight 600, letter-spacing normal, line-height 22.1px (1.3)
- text "WHY HARNESS" (e105): text rgb(107,74,0) 12px, font-weight 600, letter-spacing 0.08em (0.96px), line-height 18px (1.5)
- text "Generators, specs and audit limits keep files..." (e110): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 22.4px (1.6)
- text "Loops keep the failing run, the repair and th..." (e113): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 22.4px (1.6)
- text "Invite readers, commenters and writers. Every..." (e116): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 22.4px (1.6)
- text "The Mac app runs your local projects with you..." (e119): text rgb(51,65,79) 14px, font-weight 400, letter-spacing normal, line-height 22.4px (1.6)
- text "Built for people and agents working together" (e106): text rgb(13,26,38) 30px, font-weight 700, letter-spacing -0.01em (-0.3px), line-height 36px (1.2)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "WHY HARNESS" (p33) at 29,1180, 95x13px: 11px, font-weight 700, letter-spacing 0.08em (0.88px), line-height 14px (1.27)
- text "Built for people and agents working together" (p34) at 29,1202, 327x45px: 19px, font-weight 800, letter-spacing normal, line-height 23.8px (1.25)
- text "One structure agents can follow" (p35) at 44,1274, 220x17px: 14px, font-weight 700, letter-spacing normal, line-height 18.2px (1.3)
- text "Generators, specs and audit limits keep files..." (p36) at 44,1297, 268x53px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Proof, not promises" (p37) at 44,1385, 135x17px: 14px, font-weight 700, letter-spacing normal, line-height 18.2px (1.3)
- text "Loops keep the failing run, the repair and th..." (p38) at 44,1408, 289x52px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "Shared with your team" (p39) at 44,1496, 155x17px: 14px, font-weight 700, letter-spacing normal, line-height 18.2px (1.3)
- text "Invite readers, commenters and writers. Every..." (p40) at 44,1519, 299x52px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
- text "On your Mac and in the browser" (p41) at 44,1606, 217x17px: 14px, font-weight 700, letter-spacing normal, line-height 18.2px (1.3)
- text "The Mac app runs your local projects with you..." (p42) at 44,1630, 301x52px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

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
- one box (e108) around the 2 rows from text "One structure agents can follow" (e109) to text "Generators, specs and audit limits keep files..." (e110)
- one box (e111) around the 2 rows from text "Proof, not promises" (e112) to text "Loops keep the failing run, the repair and th..." (e113)
- one box (e114) around the 2 rows from text "Shared with your team" (e115) to text "Invite readers, commenters and writers. Every..." (e116)
- one box (e117) around the 2 rows from text "On your Mac and in the browser" (e118) to text "The Mac app runs your local projects with you..." (e119)
- 30px text: "Built for people and agents w..."
- 17px text: "One structure agents can follow", "Proof, not promises", "Shared with your team", "On your Mac and in the browser"
- 14px text: "Generators, specs and audit l...", "Loops keep the failing run, t...", "Invite readers, commenters an...", "The Mac app runs your local p..."
- 12px text: "WHY HARNESS"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "One structure agents can follow" (e109): text rgb(13,26,38) 17px bold
- text "Proof, not promises" (e112): text rgb(13,26,38) 17px bold
- text "Shared with your team" (e115): text rgb(13,26,38) 17px bold
- text "On your Mac and in the browser" (e118): text rgb(13,26,38) 17px bold
- text "WHY HARNESS" (e105): text rgb(107,74,0) 12px bold
- text "Generators, specs and audit limits keep files..." (e110): text rgb(51,65,79) 14px regular
- text "Loops keep the failing run, the repair and th..." (e113): text rgb(51,65,79) 14px regular
- text "Invite readers, commenters and writers. Every..." (e116): text rgb(51,65,79) 14px regular
- text "The Mac app runs your local projects with you..." (e119): text rgb(51,65,79) 14px regular
- text "Built for people and agents working together" (e106): text rgb(13,26,38) 30px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "WHY HARNESS" (p33) at 29,1180, 95x13px
- text "Built for people and agents working together" (p34) at 29,1202, 327x45px
- text "One structure agents can follow" (p35) at 44,1274, 220x17px
- text "Generators, specs and audit limits keep files..." (p36) at 44,1297, 268x53px
- text "Proof, not promises" (p37) at 44,1385, 135x17px
- text "Loops keep the failing run, the repair and th..." (p38) at 44,1408, 289x52px
- text "Shared with your team" (p39) at 44,1496, 155x17px
- text "Invite readers, commenters and writers. Every..." (p40) at 44,1519, 299x52px
- text "On your Mac and in the browser" (p41) at 44,1606, 217x17px
- text "The Mac app runs your local projects with you..." (p42) at 44,1630, 301x52px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

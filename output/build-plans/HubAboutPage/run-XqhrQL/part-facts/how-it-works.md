Contract rows, fixed by the build before you started (design element, kind, example value):
- e89 text "HOW IT WORKS"
- e90 text "From an idea to a proven change in three steps"
- e93 text "1"
- e94 text "Describe the change"
- e95 text "Write the goal as a short spec. Harness generators lay out the files the way your project expects, so nothing starts from a blank page."
- e97 text "2"
- e98 text "Run the loop"
- e99 text "Your agent works in small steps: it records a failing test first, then repairs the code until that same, unchanged test passes."
- e101 text "3"
- e102 text "Ship the proof"
- e103 text "Each change lands with its tests, audit and screenshots attached. Reviewers see what was proven, not just what was claimed."

Look, read from the approved design by script and judged by the shared tester:
- text "1" (e93): background var(--hx-color-primary-fill)
- text "2" (e97): background var(--hx-color-primary-fill)
- text "3" (e101): background var(--hx-color-primary-fill)
- e97, about 29x29px: painted yellow (hue 44)
- one box (e92) around the 3 rows from text "1" (e93) to text "Write the goal as a short spec. Harness gener..." (e95)
- one box (e96) around the 3 rows from text "2" (e97) to text "Your agent works in small steps: it records a..." (e99)
- one box (e100) around the 3 rows from text "3" (e101) to text "Each change lands with its tests, audit and s..." (e103)
- 30px text: "From an idea to a proven chan..."
- 17px text: "Describe the change", "Run the loop", "Ship the proof"
- 14px text: "Write the goal as a short spe...", "Your agent works in small ste...", "Each change lands with its te..."
- 13px text: "1", "2", "3"
- 12px text: "HOW IT WORKS"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "1" (e93): 28x28px, background rgb(243,195,59), radius pill, text rgb(13,26,38) 13px bold
- text "2" (e97): 28x28px, background rgb(243,195,59), radius pill, text rgb(13,26,38) 13px bold
- text "3" (e101): 28x28px, background rgb(243,195,59), radius pill, text rgb(13,26,38) 13px bold
- text "Describe the change" (e94): text rgb(13,26,38) 17px bold
- text "Run the loop" (e98): text rgb(13,26,38) 17px bold
- text "Ship the proof" (e102): text rgb(13,26,38) 17px bold
- text "HOW IT WORKS" (e89): text rgb(107,74,0) 12px bold
- text "Write the goal as a short spec. Harness gener..." (e95): text rgb(51,65,79) 14px regular
- text "Your agent works in small steps: it records a..." (e99): text rgb(51,65,79) 14px regular
- text "Each change lands with its tests, audit and s..." (e103): text rgb(51,65,79) 14px regular
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "From an idea to a proven change in three steps" (p23) at 29,740, 318x45px
- text "1" (p24) at 53,818, 6x16px
- text "Describe the change" (p25) at 80,812, 142x17px
- text "Write the goal as a short spec. Harness gener..." (p26) at 80,835, 246x71px
- text "2" (p27) at 52,947, 8x16px
- text "Run the loop" (p28) at 80,941, 86x17px
- text "Your agent works in small steps: it records a..." (p29) at 80,964, 266x53px
- text "3" (p30) at 52,1058, 8x16px
- text "Ship the proof" (p31) at 80,1052, 98x17px
- text "Each change lands with its tests, audit and s..." (p32) at 80,1075, 258x52px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

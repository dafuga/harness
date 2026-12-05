Contract rows, fixed by the build before you started (design element, kind, example value):
- e63 text "H"
- e65 text "Harness"
- e66 text "Active"
- e69 text "F"
- e71 text "Fluora"
- e72 text "Active"
- e75 text "B"
- e77 text "BuildFlexity"
- e78 text "Active"
- e81 text "E"
- e83 text "Elan"
- e85 text "N"
- e87 text "Nudge"
- e88 text "Active"
- e91 text "H"
- e93 text "Harbor"
- e95 text "S"
- e97 text "Stepwise"
- e99 text "N"
- e101 text "Novaylo"
- e103 text "E"
- e105 text "Entrywise"
- e107 text "R"
- e109 text "RNG"

Look, read from the approved design by script and judged by the shared tester:
- text "H" (e63): background var(--hx-color-primary-tint)
- text "F" (e69): background var(--hx-color-primary-tint)
- text "B" (e75): background var(--hx-color-primary-tint)
- text "N" (e85): background var(--hx-color-primary-tint)
- e69, about 37x36px: painted yellow (hue 46)
- e73, about 8x8px: painted green (hue 157)
- one box (e62) around the 3 rows from text "H" (e63) to text "Active" (e66)
- one box (e68) around the 3 rows from text "F" (e69) to text "Active" (e72)
- one box (e74) around the 3 rows from text "B" (e75) to text "Active" (e78)
- one box (e80) around the 2 rows from text "E" (e81) to text "Elan" (e83)
- one box (e84) around the 3 rows from text "N" (e85) to text "Active" (e88)
- one box (e90) around the 2 rows from text "H" (e91) to text "Harbor" (e93)
- one box (e94) around the 2 rows from text "S" (e95) to text "Stepwise" (e97)
- one box (e98) around the 2 rows from text "N" (e99) to text "Novaylo" (e101)
- one box (e102) around the 2 rows from text "E" (e103) to text "Entrywise" (e105)
- one box (e106) around the 2 rows from text "R" (e107) to text "RNG" (e109)
- 15px text: "H", "Harness", "F", "Fluora", "B", "BuildFlexity" and 14 more
- 12px text: "Active"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "H" (e63): 36x36px, background rgb(251,235,188), radius 10px, text rgb(107,74,0) 15px bold
- text "F" (e69): 36x36px, background rgb(251,235,188), radius 10px, text rgb(107,74,0) 15px bold
- text "B" (e75): 36x36px, background rgb(251,235,188), radius 10px, text rgb(107,74,0) 15px bold
- text "E" (e81): 36x36px, background rgb(228,232,237), radius 10px, text rgb(86,96,106) 15px bold
- text "N" (e85): 36x36px, background rgb(251,235,188), radius 10px, text rgb(107,74,0) 15px bold
- text "H" (e91): 36x36px, background rgb(228,232,237), radius 10px, text rgb(86,96,106) 15px bold
- text "S" (e95): 36x36px, background rgb(228,232,237), radius 10px, text rgb(86,96,106) 15px bold
- text "N" (e99): 36x36px, background rgb(228,232,237), radius 10px, text rgb(86,96,106) 15px bold
- text "E" (e103): 36x36px, background rgb(228,232,237), radius 10px, text rgb(86,96,106) 15px bold
- text "R" (e107): 36x36px, background rgb(228,232,237), radius 10px, text rgb(86,96,106) 15px bold
- and 14 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-chip-grey-text) = #33414f
- background #1fa06e: no theme token has this value

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "H" (p5) at 39,170, 12x18px
- text "Harness" (p6) at 29,203, 69x18px
- text "F" (p8) at 225,170, 10x18px
- text "Fluora" (p9) at 214,203, 54x18px
- text "B" (p11) at 39,355, 12x18px
- text "BuildFlexity" (p12) at 29,388, 100x18px
- text "E" (p14) at 225,355, 10x18px
- text "Elan" (p15) at 214,388, 36x18px
- text "N" (p16) at 39,540, 12x18px
- text "Nudge" (p17) at 29,573, 55x18px
- text "Harbor" (p20) at 214,573, 59x18px
- text "S" (p21) at 40,725, 10x18px
- text "Stepwise" (p22) at 29,758, 77x2px
- text "Novaylo" (p24) at 214,758, 68x2px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Entrywise" (e105)
- text "RNG" (e109)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

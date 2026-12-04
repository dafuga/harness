Contract rows, fixed by the build before you started (design element, kind, example value):
- e77 text "Needs you"
- e78 text "3"
- e79 text "Oldest waiting 40 min"
- e84 text "Blocked"
- e85 text "4"
- e86 text "2 waiting on you"
- e91 text "In progress"
- e92 text "7"
- e93 text "5 projects"
- e95 text "Running sessions"
- e96 text "9"
- e97 text "On 3 computers"
- e102 text "Computers"
- e103 text "3"
- e104 text "1 overloaded"
- e106 text "Quota"
- e107 text "95%"
- e108 text "Resets 21:00"

Look, read from the approved design by script and judged by the shared tester:
- one box (e76) around the 3 rows from text "Needs you" (e77) to text "Oldest waiting 40 min" (e79)
- one box (e80) around the 3 rows from text "Blocked" (e84) to text "2 waiting on you" (e86)
- one box (e87) around the 3 rows from text "In progress" (e91) to text "5 projects" (e93)
- one box (e94) around the 3 rows from text "Running sessions" (e95) to text "On 3 computers" (e97)
- one box (e98) around the 3 rows from text "Computers" (e102) to text "1 overloaded" (e104)
- one box (e105) around the 3 rows from text "Quota" (e106) to text "Resets 21:00" (e108)
- icon beside "Blocked" (e82) and 2 more like it: <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>
- 28px text: "3", "4", "7", "9", "95%"
- 12px text: "Needs you", "Blocked", "In progress", "Running sessions", "Computers", "Quota"
- 11px text: "Oldest waiting 40 min", "2 waiting on you", "5 projects", "On 3 computers", "1 overloaded", "Resets 21:00"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Blocked" (e84): text rgb(59,70,80) 12px regular
- text "Computers" (e102): text rgb(59,70,80) 12px regular
- text "In progress" (e91): text rgb(59,70,80) 12px regular
- text "Oldest waiting 40 min" (e79): text rgb(86,96,106) 11px regular
- text "2 waiting on you" (e86): text rgb(86,96,106) 11px regular
- text "5 projects" (e93): text rgb(86,96,106) 11px regular
- text "1 overloaded" (e104): text rgb(86,96,106) 11px regular
- text "Resets 21:00" (e108): text rgb(86,96,106) 11px regular
- text "On 3 computers" (e97): text rgb(86,96,106) 11px regular
- text "Needs you" (e77): text rgb(59,70,80) 12px regular
- and 8 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-supporting) = #3b4650
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Oldest waiting 40 min" (p8) at 33,147, 132x14px
- text "2 waiting on you" (p11) at 219,147, 100x14px
- text "In progress" (p12) at 48,208, 83x15px
- text "7" (p13) at 33,228, 19x33px
- text "5 projects" (p14) at 33,266, 59x14px
- text "Running sessions" (p15) at 219,208, 128x15px
- text "9" (p16) at 219,228, 19x33px
- text "On 3 computers" (p17) at 219,266, 96x14px
- text "1 overloaded" (p20) at 33,385, 79x14px
- text "Quota" (p21) at 219,327, 44x15px
- text "95%" (p22) at 219,347, 67x33px
- text "Resets 21:00" (p23) at 219,385, 78x14px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

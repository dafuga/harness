Contract rows, fixed by the build before you started (design element, kind, example value):
- e4 text "Sessions running"
- e5 text "7"
- e6 text "4 Claude · 3 Codex"
- e8 text "Needs you"
- e9 text "3"
- e10 text "Oldest waiting 2h 14m"

Look, read from the approved design by script and judged by the shared tester:
- one box (e3) around the 3 rows from text "Sessions running" (e4) to text "4 Claude · 3 Codex" (e6)
- one box (e7) around the 3 rows from text "Needs you" (e8) to text "Oldest waiting 2h 14m" (e10)
- 30px text: "7", "3"
- 13px text: "4 Claude · 3 Codex", "Oldest waiting 2h 14m"
- 11px text: "Sessions running", "Needs you"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Sessions running" (e4): text rgb(86,96,106) 11px bold
- text "Needs you" (e8): text rgb(110,97,47) 11px bold
- text "4 Claude · 3 Codex" (e6): text rgb(86,96,106) 13px regular
- text "Oldest waiting 2h 14m" (e10): text rgb(86,96,106) 13px regular
- text "7" (e5): text rgb(13,26,38) 30px bold
- text "3" (e9): text rgb(110,97,47) 30px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-accent) = #6e612f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "3" (p3) at 119,21, 14x24px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Sessions running" (e4)
- text "4 Claude · 3 Codex" (e6)
- text "Needs you" (e8)
- text "Oldest waiting 2h 14m" (e10)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

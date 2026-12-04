Contract rows, fixed by the build before you started (design element, kind, example value):
- e115 text "History"
- e117 text "14:05"
- e118 text "You asked for this task in chat"
- e119 text "14:07"
- e120 text "The session started 4 subsessions"
- e121 text "14:39"
- e122 text "Check the importer on staging asked a question"

Look, read from the approved design by script and judged by the shared tester:
- 12px text: "History"
- 11px text: "14:05", "You asked for this task in chat", "14:07", "The session started 4 subsess...", "14:39", "Check the importer on staging..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "14:05" (e117): text rgb(26,35,48) 11px regular
- text "14:07" (e119): text rgb(26,35,48) 11px regular
- text "14:39" (e121): text rgb(26,35,48) 11px regular
- text "You asked for this task in chat" (e118): text rgb(26,35,48) 11px regular
- text "The session started 4 subsessions" (e120): text rgb(26,35,48) 11px regular
- text "Check the importer on staging asked a question" (e122): text rgb(26,35,48) 11px regular
- text "History" (e115): text rgb(26,35,48) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "History" (p27) at 16,770, 49x14px
- text "14:05" (p28) at 16,794, 35x14px
- text "You asked for this task in chat" (p29) at 68,794, 180x14px
- text "14:07" (p30) at 16,814, 35x14px
- text "The session started 4 subsessions" (p31) at 68,814, 205x14px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "14:39" (e121)
- text "Check the importer on staging asked a question" (e122)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

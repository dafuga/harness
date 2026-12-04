Contract rows, fixed by the build before you started (design element, kind, example value):
- e97 text "Queued #1"
- e98 text "Show the design canvas on iPhone"
- e100 text "Sol 6.2"
- e101 text "MacBook 2"
- e106 text "Queued #2"
- e107 text "Search across task notes"
- e109 text "Opus 5.5"
- e110 text "Primary Mac"
- e115 text "Weekly quota report by project"
- e117 text "Not scheduled"

Look, read from the approved design by script and judged by the shared tester:
- one box (e94) around the 4 rows from text "Queued #1" (e97) to text "MacBook 2" (e101)
- one box (e103) around the 4 rows from text "Queued #2" (e106) to text "Primary Mac" (e110)
- one box (e112) around the 2 rows from text "Weekly quota report by project" (e115) to text "Not scheduled" (e117)
- 14px text: "Show the design canvas on iPhone", "Search across task notes", "Weekly quota report by project"
- 12px text: "Queued #1", "Sol 6.2", "MacBook 2", "Queued #2", "Opus 5.5", "Primary Mac" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Sol 6.2" (e100): 57x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Opus 5.5" (e109): 70x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "MacBook 2" (e101): 82x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Primary Mac" (e110): 91x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Queued #1" (e97): text rgb(86,96,106) 12px regular
- text "Queued #2" (e106): text rgb(86,96,106) 12px regular
- text "Not scheduled" (e117): text rgb(86,96,106) 12px regular
- text "Show the design canvas on iPhone" (e98): text rgb(13,26,38) 14px regular
- text "Search across task notes" (e107): text rgb(13,26,38) 14px regular
- text "Weekly quota report by project" (e115): text rgb(13,26,38) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650

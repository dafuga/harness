Contract rows, fixed by the build before you started (design element, kind, example value):
- e84 text "Harness"
- e85 text "Queued #1"
- e86 text "Show the design canvas on iPhone"
- e88 text "Sol 6.2"
- e89 text "MacBook 2"
- e93 text "Harness"
- e94 text "Queued #2"
- e95 text "Search across task notes"
- e97 text "Opus 5.5"
- e98 text "Primary Mac"
- e102 text "Notes app"
- e103 text "Due today 18:00"
- e104 text "Offline drafts sync when the phone reconnects"
- e106 text "Fable 5.2"
- e110 text "Shop site"
- e111 text "Gift card balance on the checkout page"
- e113 text "Not scheduled"

Look, read from the approved design by script and judged by the shared tester:
- one box (e82) around the 5 rows from text "Harness" (e84) to text "MacBook 2" (e89)
- one box (e91) around the 5 rows from text "Harness" (e93) to text "Primary Mac" (e98)
- one box (e100) around the 4 rows from text "Notes app" (e102) to text "Fable 5.2" (e106)
- one box (e108) around the 3 rows from text "Shop site" (e110) to text "Not scheduled" (e113)
- 14px text: "Show the design canvas on iPhone", "Search across task notes", "Offline drafts sync when the ...", "Gift card balance on the chec..."
- 12px text: "Harness", "Queued #1", "Sol 6.2", "MacBook 2", "Queued #2", "Opus 5.5" and 7 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Sol 6.2" (e88): 57x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Opus 5.5" (e97): 70x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Fable 5.2" (e106): 70x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "MacBook 2" (e89): 82x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Primary Mac" (e98): 91x22px, background rgb(228,232,237), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Harness" (e84): text rgb(86,96,106) 12px bold
- text "Harness" (e93): text rgb(86,96,106) 12px bold
- text "Shop site" (e110): text rgb(86,96,106) 12px bold
- text "Queued #1" (e85): text rgb(86,96,106) 12px regular
- text "Queued #2" (e94): text rgb(86,96,106) 12px regular
- and 7 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650

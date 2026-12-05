Contract rows, fixed by the build before you started (design element, kind, example value):
- e245 text "Your decision"
- e246 text "Approve this spec before the build starts?"
- e248 text "Approve and start the build"
- e249 text "Recommended"
- e250 text "Merges the spec, then the build session starts"
- e252 text "Approve without Android"
- e253 text "iOS ships first; Android becomes a later task"
- e255 text "Ask for changes"
- e256 text "The session revises the spec and asks again"
- e258 text "Other…"
- e259 text "Write your own answer"

Look, read from the approved design by script and judged by the shared tester:
- text "Recommended" (e249): background var(--hx-color-chip-rec)
- one box (e244) around the 11 rows from text "Your decision" (e245) to text "Write your own answer" (e259)
- one box (e247) around the 3 rows from text "Approve and start the build" (e248) to text "Merges the spec, then the build session starts" (e250)
- one box (e251) around the 2 rows from text "Approve without Android" (e252) to text "iOS ships first; Android becomes a later task" (e253)
- one box (e254) around the 2 rows from text "Ask for changes" (e255) to text "The session revises the spec and asks again" (e256)
- one box (e257) around the 2 rows from text "Other…" (e258) to text "Write your own answer" (e259)
- 16px text: "Your decision"
- 14px text: "Approve and start the build", "Approve without Android", "Ask for changes", "Other…"
- 13px text: "Approve this spec before the ..."
- 12px text: "Merges the spec, then the bui...", "iOS ships first; Android beco...", "The session revises the spec ...", "Write your own answer"
- 11px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e244): 466x408px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 22px 20px 22px 20px
- text "Recommended" (e249): 107x20px, background rgb(236,223,180), radius pill, padding 2px 8px 2px 8px, text rgb(94,69,0) 11px bold
- text "Other…" (e258): text rgb(26,35,48) 14px bold
- text "Ask for changes" (e255): text rgb(26,35,48) 14px bold
- text "Approve without Android" (e252): text rgb(26,35,48) 14px bold
- text "Approve and start the build" (e248): text rgb(26,35,48) 14px bold
- text "Merges the spec, then the build session starts" (e250): text rgb(86,96,106) 12px regular
- text "iOS ships first; Android becomes a later task" (e253): text rgb(86,96,106) 12px regular
- text "The session revises the spec and asks again" (e256): text rgb(86,96,106) 12px regular
- text "Write your own answer" (e259): text rgb(86,96,106) 12px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-chip-rec) = #ecdfb4
- text: var(--hx-color-chip-rec-text) = #5e4500
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Your decision" (p28) at 16,768, 121x19px
- text "Approve this spec before the build starts?" (p29) at 16,797, 293x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

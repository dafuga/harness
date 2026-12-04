Contract rows, fixed by the build before you started (design element, kind, example value):
- e90 text "Ship the Delta importer"
- e92 text "Needs you"
- e93 text "Delta"
- e94 text "14 rows on staging have no customer. Skip them or stop the import?"
- e95 text "A subsession asks:"
- e98 text "4 subsessions"
- e103 text "Approve the Atlas release candidate"
- e106 text "Needs you"
- e107 text "Atlas"
- e109 text "Pick a name for the Birch beta"
- e112 text "Needs you"
- e113 text "Birch"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e92): background var(--hx-color-error-soft)
- text "Needs you" (e106): background var(--hx-color-error-soft)
- text "Needs you" (e112): background var(--hx-color-error-soft)
- e99, about 6x6px: painted red (hue 355)
- one box (e89) around the 6 rows from text "Ship the Delta importer" (e90) to text "4 subsessions" (e98)
- one box (e102) around the 3 rows from text "Approve the Atlas release candidate" (e103) to text "Atlas" (e107)
- one box (e108) around the 3 rows from text "Pick a name for the Birch beta" (e109) to text "Birch" (e113)
- icon beside "4 subsessions 4 subsessions" (e100): <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
- 13px text: "Ship the Delta importer", "Approve the Atlas release can...", "Pick a name for the Birch beta"
- 11px text: "Needs you", "Delta", "14 rows on staging have no cu...", "A subsession asks:", "4 subsessions", "Atlas" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e106): 74x20px, background rgb(253,234,235), radius pill, padding 0px 8px 0px 8px, text rgb(13,26,38) 11px regular
- text "Needs you" (e92): 74x20px, background rgb(253,234,235), radius pill, padding 0px 8px 0px 8px, text rgb(13,26,38) 11px regular
- text "Needs you" (e112): 74x20px, background rgb(253,234,235), radius pill, padding 0px 8px 0px 8px, text rgb(13,26,38) 11px regular
- text "4 subsessions" (e98): 129x22px, background rgb(255,255,255), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 10px, text rgb(13,26,38) 11px regular
- text "Atlas" (e107): text rgb(86,96,106) 11px regular
- text "Birch" (e113): text rgb(86,96,106) 11px regular
- text "Delta" (e93): text rgb(86,96,106) 11px regular
- text "A subsession asks:" (e95): text rgb(13,26,38) 11px bold
- text "Ship the Delta importer" (e90): text rgb(13,26,38) 13px bold
- text "14 rows on staging have no customer. Skip the..." (e94): text rgb(59,70,80) 11px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-soft) = #fdeaeb
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-control) = #ffffff
- border: var(--hx-color-border) = #d2d6dc
- background: var(--hx-color-error) = #ad434b

Contract rows, fixed by the build before you started (design element, kind, example value):
- e136 button "Morning brief weekdays"
- e139 text "07:30"
- e140 text "Morning brief weekdays"
- e142 text "daniel-primary-mbp"
- e146 text "Repeats"

Look, read from the approved design by script and judged by the shared tester:
- text "Repeats" (e146): background var(--hx-color-info-soft)
- one box (e136) around the 5 rows from button "Morning brief weekdays" (e136) to text "Repeats" (e146)
- icon beside "daniel-primary-mbp daniel-primary-mbp" (e143): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1.3"/><path d="M6 13.5h4M8 11v2.5"/></svg>
- icon beside "Repeats Repeats" (e147): <svg viewBox="0 0 16 16"><path d="M3 7V6.2A2.2 2.2 0 0 1 5.2 4H13M13 9v.8a2.2 2.2 0 0 1-2.2 2.2H3"/><path d="M11 2.5 13 4l-2 1.5M5 14.5 3 13l2-1.5"/></svg>
- icon (e150): <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
- 14px text: "Morning brief weekdays"
- 13px text: "07:30"
- 12px text: "daniel-primary-mbp", "Repeats"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e136): 357x72px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 12px, padding 12px 14px 12px 14px
- text "Repeats" (e146): 84x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "07:30" (e139): text rgb(59,70,80) 13px bold
- text "daniel-primary-mbp" (e142): text rgb(86,96,106) 12px regular
- text "Morning brief weekdays" (e140): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-supporting) = #3b4650
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-info-soft) = #e8f3ff
- border: var(--hx-color-info-line) = #b6c8db
- text: var(--hx-color-info-ink) = #1b5a99

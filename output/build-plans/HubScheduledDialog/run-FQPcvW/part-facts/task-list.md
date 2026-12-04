Contract rows, fixed by the build before you started (design element, kind, example value):
- e226 button "Morning brief for Daniel"
- e227 text "07:30"
- e229 text "Morning brief for Daniel"
- e230 text "Chief of Staff · primary Mac"
- e231 text "Every day"
- e235 button "Nudge production call test"
- e236 text "09:00"
- e238 text "Nudge production call test"
- e239 text "Grok Bot · the box"
- e240 text "One-off"

Look, read from the approved design by script and judged by the shared tester:
- one box (e226) around the 5 rows from button "Morning brief for Daniel" (e226) to text "Every day" (e231)
- one box (e235) around the 5 rows from button "Nudge production call test" (e235) to text "One-off" (e240)
- icon beside "Every day Every day" (e232): <svg viewBox="0 0 16 16"><path d="M2.5 8a5.5 5.5 0 0 1 9.6-3.7M13.5 8a5.5 5.5 0 0 1-9.6 3.7M12.5 1.8v2.7H9.8M3.5 14.2v-2.7h2.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
- 14px text: "07:30", "Morning brief for Daniel", "09:00", "Nudge production call test"
- 12px text: "Chief of Staff · primary Mac", "Every day", "Grok Bot · the box", "One-off"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Morning brief for Daniel" (e226): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- button "Nudge production call test" (e235): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- text "One-off" (e240): text rgb(86,96,106) 12px regular
- text "07:30" (e227): text rgb(13,26,38) 14px bold
- text "09:00" (e236): text rgb(13,26,38) 14px bold
- text "Every day" (e231): text rgb(86,96,106) 12px regular
- text "Chief of Staff · primary Mac" (e230): text rgb(86,96,106) 12px regular
- text "Grok Bot · the box" (e239): text rgb(86,96,106) 12px regular
- text "Morning brief for Daniel" (e229): text rgb(13,26,38) 14px bold
- text "Nudge production call test" (e238): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a

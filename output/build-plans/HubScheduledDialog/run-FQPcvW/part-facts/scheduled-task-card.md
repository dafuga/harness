Contract rows, fixed by the build before you started (design element, kind, example value):
- e235 button "Nudge production call test"
- e236 text "09:00"
- e238 text "Nudge production call test"
- e239 text "Grok Bot · the box"
- e240 text "One-off"

Look, read from the approved design by script and judged by the shared tester:
- one box (e235) around the 5 rows from button "Nudge production call test" (e235) to text "One-off" (e240)
- 14px text: "09:00", "Nudge production call test"
- 12px text: "Grok Bot · the box", "One-off"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e235): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- text "One-off" (e240): text rgb(86,96,106) 12px regular
- text "09:00" (e236): text rgb(13,26,38) 14px bold
- text "Grok Bot · the box" (e239): text rgb(86,96,106) 12px regular
- text "Nudge production call test" (e238): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a

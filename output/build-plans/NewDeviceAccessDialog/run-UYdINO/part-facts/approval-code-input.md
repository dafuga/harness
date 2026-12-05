Contract rows, fixed by the build before you started (design element, kind, example value):
- e207 textbox "Type the code shown on the new device", placeholder "Type the code shown on the new device"

Style, read from the approved design by script and judged by the shared tester:
- this part (e207): 516x46px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, placeholder rgb(86,96,106)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour. A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- placeholder: var(--hx-color-text-muted) = #56606a (board #6f7683)

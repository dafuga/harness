Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 textbox "Write your answer…"

Style, read from the approved design by script and judged by the shared tester:
- this part (e198): 471x280px, background rgb(250,252,254), border 1px solid rgb(226,194,98), radius 10px, padding 12px 14px 12px 14px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-primary-line-strong) = #e2c262

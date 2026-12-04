Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Style, read from the approved design by script and judged by the shared tester:
- this part (e197): 586x133px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 14px 16px 14px 16px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)

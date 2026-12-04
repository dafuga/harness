Contract rows, fixed by the build before you started (design element, kind, example value):
- e216 textbox "Reply to the Chief of Staff"

Style, read from the approved design by script and judged by the shared tester:
- this part (e216): 437x96px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Reply to the Chief of Staff" (p5) at 29,475, 177x18px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

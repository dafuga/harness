Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Content slot dialog-body: 456x386 px at 492,287 on the artboard, given by the plan.

Style, read from the approved design by script and judged by the shared tester:
- this part (e240): 480x410px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 14px, padding 28px 28px 24px 28px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

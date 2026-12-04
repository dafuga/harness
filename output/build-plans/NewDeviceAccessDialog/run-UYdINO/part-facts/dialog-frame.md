Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Content slot dialog-body: 576x420 px at 432,270 on the artboard, given by the plan.

Style, read from the approved design by script and judged by the shared tester:
- this part (e190): 600x443px, background rgb(242,245,250), border 1px solid rgb(201,196,172), radius 14px, padding 24px 24px 22px 24px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

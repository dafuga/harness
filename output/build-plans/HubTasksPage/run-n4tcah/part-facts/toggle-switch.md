Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Style, read from the approved design by script and judged by the shared tester:
- this part (e80): 42x24px, background rgb(209,212,217), radius pill
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-border) = #d1d4d9

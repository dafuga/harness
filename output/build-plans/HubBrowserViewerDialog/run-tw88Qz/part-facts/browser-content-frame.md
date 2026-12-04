Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Look, read from the approved design by script and judged by the shared tester:
- icon (e199): <svg width="52" height="12" viewBox="0 0 52 12"><circle cx="6" cy="6" r="5" fill="var(--border2)"/><circle cx="26" cy="6" r="5" fill="var(--border2)"/><circle cx="46" cy="6" r="5" fill="var(--border2)"/></svg>
- icon (e204): <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6" cy="6" r="4.5"/><path d="M1.5 6h9M6 1.5c2 2.5 2 6.500 0 9M6 1.500c-2 2.500-2 6.500 0 9"/></svg>
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e197): 471x430px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0

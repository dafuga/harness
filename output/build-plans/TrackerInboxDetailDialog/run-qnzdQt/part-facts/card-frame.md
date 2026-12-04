Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Style, read from the approved design by script and judged by the shared tester:
- this part (e49): 862x198px, background rgb(241,233,207), border 1px solid rgb(214,196,138), radius 12px, padding 18px 20px 18px 20px
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e218 text "{session title}"
- e218 link "{session title}"
- e219 text "From {origin}"

Look, read from the approved design by script and judged by the shared tester:
- text "From {origin}" (e219): background var(--hx-color-chip-run)
- one box (e217) around the 2 rows from text "{session title}" (e218) to text "From {origin}" (e219)
- 14px text: "{session title}"
- 12px text: "From {origin}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e217): 552x43px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px
- text "From {origin}" (e219): 93x21px, background rgb(212,238,226), radius pill, padding 2px 8px 2px 8px, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 17.4px (1.45)
- text "{session title}" (e218): text rgb(27,90,153) 14px, font-weight 600, letter-spacing normal, line-height 20.3px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645

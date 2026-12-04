Contract rows, fixed by the build before you started (design element, kind, example value):
- e216 text "Running sessions"
- e218 text "{session title}"
- e218 link "{session title}"
- e219 text "From {origin}"
- e220 text "{count} without listed details"

Look, read from the approved design by script and judged by the shared tester:
- text "From {origin}" (e219): background var(--hx-color-chip-run)
- one box (e215) around the 4 rows from text "Running sessions" (e216) to text "{count} without listed details" (e220)
- one box (e217) around the 2 rows from text "{session title}" (e218) to text "From {origin}" (e219)
- 15px text: "Running sessions"
- 14px text: "{session title}", "{count} without listed details"
- 12px text: "From {origin}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e215): 586x135px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 14px 16px 14px 16px
- text "From {origin}" (e219): 93x21px, background rgb(212,238,226), radius pill, padding 2px 8px 2px 8px, text rgb(12,102,69) 12px bold
- text "{session title}" (e218): text rgb(27,90,153) 14px bold
- text "{count} without listed details" (e220): text rgb(86,96,106) 14px regular
- text "Running sessions" (e216): text rgb(26,35,48) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1000: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Running sessions" (p12) at 31,495, 136x18px
- text "{session title}" (p13) at 31,538, 92x17px
- text "From {origin}" (p14) at 141,539, 77x15px
- text "{count} without listed details" (p17) at 31,634, 184x17px
- button "{session title}" (p13) at 31,537, 92x20px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

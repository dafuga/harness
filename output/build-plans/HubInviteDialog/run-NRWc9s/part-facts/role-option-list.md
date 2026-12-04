Contract rows, fixed by the build before you started (design element, kind, example value):
- e85 text "Write · read, comment and ask AI"
- e86 text "Comment · read and leave comments"
- e89 text "Read · browse only"

Look, read from the approved design by script and judged by the shared tester:
- one box (e84) around the 3 rows from text "Write · read, comment and ask AI" (e85) to text "Read · browse only" (e89)
- icon beside "Comment · read and leave comments Comment · r..." (e87): <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
- 14px text: "Write · read, comment and ask AI", "Comment · read and leave comm...", "Read · browse only"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e84): 470x134px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 4px 4px 4px 4px
- text "Comment · read and leave comments" (e86): 460x40px, background rgb(228,232,237), radius 6px, padding 0px 10px 0px 10px, text rgb(26,35,48) 14px bold
- text "Write · read, comment and ask AI" (e85): text rgb(26,35,48) 14px regular
- text "Read · browse only" (e89): text rgb(26,35,48) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)

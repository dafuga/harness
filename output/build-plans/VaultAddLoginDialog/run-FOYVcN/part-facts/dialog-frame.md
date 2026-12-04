Contract rows, fixed by the build before you started (design element, kind, example value):
- e3 text "Add login"
- e4 button "Close"

Content slot dialog-body: 640x723 px at 800,77 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Add login" (e5): <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg>
- 20px text: "Add login"
- button "Close" (e4): its box is drawn 36x36px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e1): 640x800px, background rgb(242,245,250), border-left 1px solid rgb(207,214,224), square corners
- button "Close" (e4): 36x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 1px 6px 1px 6px
- text "Add login" (e3): 639x77px, border-bottom 1px solid rgb(207,214,224), square corners, padding 20px 28px 20px 28px, text rgb(26,35,48) 20px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

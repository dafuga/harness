Contract rows, fixed by the build before you started (design element, kind, example value):
- e5 text "Password import request"
- e6 button "Close"

Content slot dialog-body: 520x731 px at 920,69 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- one box (e3) around the 2 rows from text "Password import request" (e5) to button "Close" (e6)
- icon beside "Password import request" (e7): <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>
- 18px text: "Password import request"
- button "Close" (e6): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e3): 520x800px, background rgb(242,245,250), border-left 1px solid rgb(207,214,224), square corners
- button "Close" (e6): 32x32px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Password import request" (e5): 519x69px, border-bottom 1px solid rgb(207,214,224), square corners, padding 18px 24px 18px 24px, text rgb(26,35,48) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

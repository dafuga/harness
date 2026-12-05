Contract rows, fixed by the build before you started (design element, kind, example value):
- e80 text "Run the weekly approvals"
- e82 text "Due now"
- e83 text "Atlas · Weekly"

Look, read from the approved design by script and judged by the shared tester:
- text "Due now" (e82): background var(--hx-color-primary-soft)
- icon (e86): <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>
- icon (e89): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>
- 13px text: "Run the weekly approvals"
- 11px text: "Due now", "Atlas · Weekly"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e78): 569x61px, background rgb(242,245,250), border-bottom 1px solid rgb(207,214,224), square corners, padding 0px 17px 0px 16px
- text "Due now" (e82): 62x18px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Atlas · Weekly" (e83): text rgb(86,96,106) 11px regular
- text "Run the weekly approvals" (e80): text rgb(13,26,38) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d3dae4)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-warning-line) = #fadeb3 (board #fae4a7)
- text: var(--hx-color-text-muted) = #56606a (board #5b6876)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

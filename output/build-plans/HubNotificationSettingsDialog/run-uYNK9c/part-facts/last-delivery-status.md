Contract rows, fixed by the build before you started (design element, kind, example value):
- e223 text "Last delivery status line (wording comes from lastDelivery in hubHomeNotificationText; that file is not in the source)"

Look, read from the approved design by script and judged by the shared tester:
- icon (e220): <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>
- 13px text: "Last delivery status line (wo..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e219): 463x62px, background rgb(227,230,235), radius 8px, padding 12px 14px 12px 14px
- text "Last delivery status line (wording comes from..." (e223): 463x62px, background rgb(227,230,235), radius 8px, padding 12px 14px 12px 14px, text rgb(68,77,88) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Last delivery status line (wording comes from..." (p8) at 63,444, 274x78px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

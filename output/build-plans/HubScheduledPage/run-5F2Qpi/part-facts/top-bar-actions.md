Contract rows, fixed by the build before you started (design element, kind, example value):
- e94 text "Schedule"
- e95 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- text "Schedule" (e94): background var(--hx-color-primary-fill)
- e91, about 127x41px: painted yellow (hue 44)
- icon beside "Schedule" (e92): <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg>
- icon (e96): <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>
- 14px text: "Schedule"
- button "Close" (e95): its box is drawn 40x40px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Close" (e95): 40x40px, background rgb(242,245,250), border 1px solid rgb(182,200,219), radius 10px
- text "Schedule" (e94): 126x40px, background rgb(243,195,59), radius 10px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Schedule" (p3) at 156,99, 78x18px
- button "Close" (p41) at 330,24, 44x44px
- button "Schedule" (p3) at 16,86, 358x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e200 text "Flow"
- e202 text "Session"
- e205 text "Queue"
- e208 text "Sender"
- e211 text "Phone"

Look, read from the approved design by script and judged by the shared tester:
- icon (e203) and 2 more like it: <svg width="20" height="12" viewBox="0 0 20 12"><path d="M0 6H17M12 1L18 6L12 11" fill="none" stroke="var(--muted)" stroke-width="1.5"/></svg>; 20x12px; colour var(--hx-color-text-muted) = #56606a
- 14px text: "Flow"
- 13px text: "Session", "Queue", "Sender", "Phone"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Session" (e202): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px bold
- text "Queue" (e205): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px bold
- text "Sender" (e208): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px bold
- text "Phone" (e211): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px bold
- text "Flow" (e200): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Flow" (p5) at 16,206, 42x19px
- text "Session" (p6) at 24,247, 56x15px
- text "Queue" (p7) at 124,247, 47x15px
- text "Sender" (p8) at 217,247, 52x15px
- text "Phone" (p9) at 315,247, 46x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

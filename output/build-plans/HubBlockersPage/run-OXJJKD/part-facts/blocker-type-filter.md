Contract rows, fixed by the build before you started (design element, kind, example value):
- e13 text "All"
- e13 button "All"
- e14 text "Decision"
- e14 button "Decision"
- e15 text "Cost"
- e15 button "Cost"
- e16 text "Access"
- e16 button "Access"
- e17 text "Waiting"
- e17 button "Waiting"
- e18 text "Person"
- e18 button "Person"
- e19 text "Technical"
- e19 button "Technical"

Look, read from the approved design by script and judged by the shared tester:
- icon (e11): <svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 3h12l-4.5 5.5V13l-3-1.5V8.5z" fill="currentColor"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- 13px text: "All", "Decision", "Cost", "Access", "Waiting", "Person" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "All" (e13): 49x32px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 6px 14px 6px 14px, text rgb(13,26,38) 13px bold
- text "Cost" (e15): 59x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius pill, padding 6px 14px 6px 14px, text rgb(51,65,79) 13px regular
- text "Access" (e16): 75x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius pill, padding 6px 14px 6px 14px, text rgb(51,65,79) 13px regular
- text "Person" (e18): 74x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius pill, padding 6px 14px 6px 14px, text rgb(51,65,79) 13px regular
- text "Waiting" (e17): 79x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius pill, padding 6px 14px 6px 14px, text rgb(51,65,79) 13px regular
- text "Decision" (e14): 85x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius pill, padding 6px 14px 6px 14px, text rgb(51,65,79) 13px regular
- text "Technical" (e19): 90x32px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius pill, padding 6px 14px 6px 14px, text rgb(51,65,79) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-text-muted) = #56606a (board #5a6674)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All" (p4) at 33,151, 20x16px
- text "Decision" (p5) at 95,151, 67x16px
- text "Cost" (p6) at 204,151, 35x16px
- text "Access" (p7) at 281,151, 54x16px
- text "Waiting" (p8) at 33,203, 61x16px
- text "Person" (p9) at 136,203, 54x16px
- text "Technical" (p10) at 232,203, 73x16px
- button "All" (p4) at 16,137, 54x44px
- button "Decision" (p5) at 78,137, 101x44px
- button "Cost" (p6) at 187,137, 69x44px
- button "Access" (p7) at 264,137, 88x44px
- button "Waiting" (p8) at 16,189, 95x44px
- button "Person" (p9) at 119,189, 88x44px
- button "Technical" (p10) at 215,189, 107x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

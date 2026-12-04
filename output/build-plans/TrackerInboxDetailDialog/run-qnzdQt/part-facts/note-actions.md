Contract rows, fixed by the build before you started (design element, kind, example value):
- e71 text "Add note"
- e71 button "Add note"
- e74 text "Flag for follow-up"
- e74 button "Flag for follow-up"
- e77 text "Review again"
- e77 button "Review again"
- e84 text "Review before sending"
- e84 button "Review before sending"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Add note Add note" (e72): <svg viewBox="0 0 16 16"><path d="M3 13l1-3 7-7 2 2-7 7z"/></svg>
- icon beside "Flag for follow-up Flag for follow-up" (e75): <svg viewBox="0 0 16 16"><path d="M4 14V2M4 3h8l-2 3 2 3H4"/></svg>
- icon beside "Review again Review again" (e78): <svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 11-1.5-3.5M13 2v3h-3"/></svg>
- 13.5px text: "Add note", "Flag for follow-up", "Review again", "Review before sending"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Add note" (e71): 112x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 13.5px bold
- text "Review again" (e77): 139x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 13.5px bold
- text "Flag for follow-up" (e74): 168x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 13.5px bold
- text "Review before sending" (e84): 178x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 13.5px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Add note" (p16) at 81,533, 60x17px
- text "Flag for follow-up" (p17) at 220,533, 118x17px
- text "Review again" (p18) at 151,589, 88x17px
- text "Review before sending" (p20) at 119,784, 152x17px
- button "Add note" (p16) at 31,519, 160x46px
- button "Flag for follow-up" (p17) at 199,519, 160x46px
- button "Review again" (p18) at 31,575, 328x46px
- button "Review before sending" (p20) at 31,770, 328x46px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

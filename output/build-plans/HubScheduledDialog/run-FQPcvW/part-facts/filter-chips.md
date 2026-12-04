Contract rows, fixed by the build before you started (design element, kind, example value):
- e201 text "All"
- e201 button "All"
- e202 text "6"
- e203 text "Routines"
- e203 button "Routines"
- e204 text "5"
- e205 text "One-off"
- e205 button "One-off"
- e206 text "1"
- e207 text "Paused"
- e207 button "Paused"
- e208 text "1"

Look, read from the approved design by script and judged by the shared tester:
- text "6" (e202): background var(--hx-color-primary-soft)
- one box (e201) around the 2 rows from text "All" (e201) to text "6" (e202)
- one box (e203) around the 2 rows from text "Routines" (e203) to text "5" (e204)
- one box (e205) around the 2 rows from text "One-off" (e205) to text "1" (e206)
- one box (e207) around the 2 rows from text "Paused" (e207) to text "1" (e208)
- 13px text: "All", "Routines", "One-off", "Paused"
- 12px text: "6", "5", "1"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e200): 519x67px, background rgb(242,245,250), border-bottom 1px solid rgb(210,214,220), square corners, padding 16px 24px 16px 24px
- text "6" (e202): 22x20px, background rgb(252,242,212), radius pill, padding 0px 6px 0px 6px, text rgb(107,74,0) 12px bold
- text "5" (e204): 22x20px, background rgb(227,230,235), radius pill, padding 0px 6px 0px 6px, text rgb(51,65,79) 12px regular
- text "1" (e206): 22x20px, background rgb(227,230,235), radius pill, padding 0px 6px 0px 6px, text rgb(51,65,79) 12px regular
- text "1" (e208): 22x20px, background rgb(227,230,235), radius pill, padding 0px 6px 0px 6px, text rgb(51,65,79) 12px regular
- text "All" (e201): 73x34px, background rgb(236,237,238), border 1px solid rgb(178,184,191), radius pill, padding 0px 10px 0px 12px, text rgb(13,26,38) 13px bold
- text "Paused" (e207): 100x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius pill, padding 0px 10px 0px 12px, text rgb(86,96,106) 13px regular
- text "One-off" (e205): 102x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius pill, padding 0px 10px 0px 12px, text rgb(86,96,106) 13px regular
- text "Routines" (e203): 110x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius pill, padding 0px 10px 0px 12px, text rgb(86,96,106) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- background: var(--hx-color-selected) = #ecedee
- border: var(--hx-color-border-strong) = #b2b8bf
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-soft) = #fcf2d4
- text: var(--hx-color-primary-ink) = #6b4a00
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-chip-grey) = #e3e6eb
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x800: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "All" (p4) at 27,106, 19x15px
- text "6" (p5) at 52,106, 9x15px
- text "Routines" (p6) at 89,106, 65x15px
- text "5" (p7) at 160,106, 9x15px
- text "1" (p9) at 257,106, 9x15px
- button "All 6" (p43) at 16,91, 56x44px
- button "Routines 5" (p44) at 78,91, 102x44px
- button "One-off 1" (p45) at 186,91, 92x44px
- button "Paused 1" (p46) at 284,91, 90x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

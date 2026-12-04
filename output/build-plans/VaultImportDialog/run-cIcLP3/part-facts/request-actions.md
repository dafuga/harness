Contract rows, fixed by the build before you started (design element, kind, example value):
- e32 text "Import with Face ID"
- e32 button "Import with Face ID"
- e33 text "Deny"
- e33 button "Deny"

Look, read from the approved design by script and judged by the shared tester:
- text "Import with Face ID" (e32): background var(--hx-color-primary)
- button "Import with Face ID" (e32): background var(--hx-color-primary), filled yellow (hue 42)
- 15px text: "Import with Face ID", "Deny"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Import with Face ID" (e32): 471x46px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 10px, padding 12px 16px 12px 16px, text rgb(255,255,255) 15px bold
- text "Deny" (e33): 471x46px, background rgb(250,252,254), border 1px solid rgb(222,180,183), radius 10px, padding 12px 16px 12px 16px, text rgb(161,24,31) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-error-line) = #deb4b7 (board #e8a0a3)
- text: var(--hx-color-error-ink) = #a1181f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Import with Face ID" (p14) at 130,479, 158x22px
- text "Deny" (p15) at 175,537, 40x22px
- button "Import with Face ID" (p14) at 17,466, 356x48px
- button "Deny" (p15) at 17,524, 356x48px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

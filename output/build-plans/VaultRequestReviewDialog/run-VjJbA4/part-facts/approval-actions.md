Contract rows, fixed by the build before you started (design element, kind, example value):
- e89 text "Approve with Touch ID"
- e89 button "Approve with Touch ID"
- e92 text "Deny"
- e92 button "Deny"

Look, read from the approved design by script and judged by the shared tester:
- text "Approve with Touch ID" (e89): background var(--hx-color-primary-fill)
- button "Approve with Touch ID" (e89): background var(--hx-color-primary-fill), filled yellow (hue 44)
- icon beside "Approve with Touch ID Approve with Touch ID" (e90): <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 14px text: "Approve with Touch ID", "Deny"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Deny" (e92): 77x44px, background rgb(242,245,250), border 1px solid rgb(222,180,183), radius 8px, padding 0px 20px 0px 20px, text rgb(161,24,31) 14px bold
- text "Approve with Touch ID" (e89): 541x44px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 8px, padding 0px 20px 0px 20px, text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-fill) = #f3c33b
- border: var(--hx-color-primary-line-strong) = #e2c262
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-error-line) = #deb4b7 (board #e8a0a3)
- text: var(--hx-color-error-ink) = #a1181f
- icon: var(--hx-color-text) = #0d1a26

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1200: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Deny" (p34) at 176,1082, 38x18px
- button "Deny" (p34) at 16,1067, 358x48px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Approve with Touch ID" (e89)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

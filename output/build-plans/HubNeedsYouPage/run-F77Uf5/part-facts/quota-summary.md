Contract rows, fixed by the build before you started (design element, kind, example value):
- e42 text "Quota"
- e46 text "Claude"
- e47 text "5 hour"
- e50 text "left · resets 21:10"
- e51 text "64%"
- e54 text "Codex"
- e55 text "weekly"
- e58 text "left · resets Mon"
- e59 text "22%"

Look, read from the approved design by script and judged by the shared tester:
- e49, about 153x6px: painted blue (hue 211)
- one box (e41) around the 9 rows from text "Quota" (e42) to text "22%" (e59)
- 14px text: "Claude", "5 hour", "Codex", "weekly"
- 12px text: "left · resets 21:10", "64%", "left · resets Mon", "22%"
- 11px text: "Quota"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e41): 360x108px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 14px 16px 14px 16px
- text "64%" (e51): text rgb(86,96,106) 12px regular
- text "22%" (e59): text rgb(86,96,106) 12px regular
- text "5 hour" (e47): text rgb(86,96,106) 14px regular
- text "Codex" (e54): text rgb(13,26,38) 14px bold
- text "weekly" (e55): text rgb(86,96,106) 14px regular
- text "Claude" (e46): text rgb(13,26,38) 14px bold
- text "left · resets 21:10" (e50): text rgb(86,96,106) 12px regular
- text "left · resets Mon" (e58): text rgb(86,96,106) 12px regular
- text "Quota" (e42): text rgb(86,96,106) 11px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-muted) = #56606a
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-badge-slate) = #5d6f8c (board #4875a4)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "64%" (p5) at 208,21, 47x24px
- text "22%" (p7) at 297,21, 47x24px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Quota" (e42)
- text "5 hour" (e47)
- text "left · resets 21:10" (e50)
- text "weekly" (e55)
- text "left · resets Mon" (e58)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

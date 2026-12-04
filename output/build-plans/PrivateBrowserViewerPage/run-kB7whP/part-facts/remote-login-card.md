Contract rows, fixed by the build before you started (design element, kind, example value):
- e78 text "Email address"
- e79 text "Personal account"
- e80 text "Continue"
- e80 button "Continue"

Look, read from the approved design by script and judged by the shared tester:
- 15px text: "Personal account", "Continue"
- 13px text: "Email address"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Personal account" (e79): 360x44px, background rgb(250,252,254), border 1px solid rgb(178,184,191), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 15px regular
- text "Continue" (e80): 360x44px, background rgb(13,26,38), radius 8px, text rgb(250,252,254) 15px bold
- text "Email address" (e78): text rgb(51,65,79) 13px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-surface-card) = #fafcfe

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x740: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Email address" (p4) at 33,368, 88x16px
- text "Personal account" (p5) at 48,407, 125x18px
- text "Continue" (p6) at 161,473, 68x18px
- textbox "Email address" (p16) at 33,391, 324x52px
- button "Continue" (p6) at 33,457, 324x52px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

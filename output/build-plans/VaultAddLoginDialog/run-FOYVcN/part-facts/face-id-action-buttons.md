Contract rows, fixed by the build before you started (design element, kind, example value):
- e22 text "Review with Face ID"
- e22 button "Review with Face ID"
- e25 text "Add with Face ID"
- e25 button "Add with Face ID"
- e28 text "Deny"
- e28 button "Deny"

Look, read from the approved design by script and judged by the shared tester:
- text "Review with Face ID" (e22): background var(--hx-color-primary-soft)
- button "Review with Face ID" (e22): background var(--hx-color-primary-soft)
- text "Deny" (e28): background var(--hx-color-chip-need)
- button "Deny" (e28): background var(--hx-color-chip-need)
- icon (e26): <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5l3.5 3.5L14 5.5"/></svg>
- icon (e29): <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="9" r="6"/><path d="M4.8 13.2l8.4-8.4"/></svg>
- 14px text: "Review with Face ID", "Add with Face ID", "Deny"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Review with Face ID" (e22): 583x46px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 1px 6px 1px 6px, text rgb(107,74,0) 14px bold
- text "Add with Face ID" (e25): 583x46px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 1px 6px 1px 6px, text rgb(26,35,48) 14px bold
- text "Deny" (e28): 583x46px, background rgb(243,221,225), border 1px solid rgb(210,214,220), radius 10px, padding 1px 6px 1px 6px, text rgb(161,24,31) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- border: var(--hx-color-border) = #d2d6dc (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Review with Face ID" (p10) at 137,595, 144x19px
- text "Add with Face ID" (p11) at 148,653, 122x19px
- text "Deny" (p12) at 176,711, 38x19px
- button "Review with Face ID" (p10) at 16,580, 358x48px
- button "Add with Face ID" (p11) at 16,638, 358x48px
- button "Deny" (p12) at 16,696, 358x48px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

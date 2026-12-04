Contract rows, fixed by the build before you started (design element, kind, example value):
- e11 text "Add a login for npm"
- e13 text "Site"
- e14 text "npmjs.com"
- e16 text "Computer"
- e17 text "Studio Mac"
- e19 text "Time left"
- e20 text "45s"
- e22 text "Review with Face ID"
- e22 button "Review with Face ID"
- e25 text "Add with Face ID"
- e25 button "Add with Face ID"
- e28 text "Deny"
- e28 button "Deny"
- e3 text "Add login"
- e4 button "Close"
- e9 text "Login"

Look, read from the approved design by script and judged by the shared tester:
- text "45s" (e20): background var(--hx-color-primary-soft)
- text "Review with Face ID" (e22): background var(--hx-color-primary-soft)
- button "Review with Face ID" (e22): background var(--hx-color-primary-soft)
- text "Deny" (e28): background var(--hx-color-chip-need)
- button "Deny" (e28): background var(--hx-color-chip-need)
- one box (e10) around the 7 rows from text "Add a login for npm" (e11) to text "45s" (e20)
- icon beside "Add with Face ID Add with Face ID" (e26): <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5l3.5 3.5L14 5.5"/></svg>
- icon beside "Deny Deny" (e29): <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="9" r="6"/><path d="M4.8 13.2l8.4-8.4"/></svg>
- icon beside "Add login" (e5): <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg>
- 20px text: "Add login"
- 18px text: "Add a login for npm"
- 14px text: "Site", "npmjs.com", "Computer", "Studio Mac", "Time left", "45s" and 3 more
- 12px text: "Login"
- button "Close" (e4): its box is drawn 36x36px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Close" (e4): 36x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 1px 6px 1px 6px
- text "45s" (e20): 52x25px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius pill, padding 3px 12px 3px 12px, text rgb(107,74,0) 14px bold
- text "Add login" (e3): 639x77px, border-bottom 1px solid rgb(207,214,224), square corners, padding 20px 28px 20px 28px, text rgb(26,35,48) 20px bold
- text "Add a login for npm" (e11): 541x38px, border-bottom 1px solid rgb(207,214,224), square corners, padding 0px 0px 16px 0px, text rgb(26,35,48) 18px bold
- text "Review with Face ID" (e22): 583x46px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 1px 6px 1px 6px, text rgb(107,74,0) 14px bold
- text "Add with Face ID" (e25): 583x46px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 1px 6px 1px 6px, text rgb(26,35,48) 14px bold
- text "Deny" (e28): 583x46px, background rgb(243,221,225), border 1px solid rgb(210,214,220), radius 10px, padding 1px 6px 1px 6px, text rgb(161,24,31) 14px bold
- text "Site" (e13): text rgb(86,96,106) 14px regular
- text "Time left" (e19): text rgb(86,96,106) 14px regular
- text "Computer" (e16): text rgb(86,96,106) 14px regular
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-surface-card) = #fafcfe
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- border: var(--hx-color-border) = #d2d6dc (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x760: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Add login" (p1) at 16,24, 83x21px
- text "Login" (p2) at 33,102, 41x15px
- text "Add a login for npm" (p3) at 33,128, 160x20px
- text "Site" (p4) at 33,175, 27x19px
- text "npmjs.com" (p5) at 277,175, 80x19px
- text "Computer" (p6) at 33,219, 70x19px
- text "Studio Mac" (p7) at 275,219, 82x19px
- text "Time left" (p8) at 33,263, 62x19px
- text "45s" (p9) at 318,263, 28x19px
- text "Review with Face ID" (p10) at 137,595, 144x19px
- text "Add with Face ID" (p11) at 148,653, 122x19px
- text "Deny" (p12) at 176,711, 38x19px
- button "Close" (p13) at 330,12, 44x44px
- button "Review with Face ID" (p10) at 16,580, 358x48px
- button "Add with Face ID" (p11) at 16,638, 358x48px
- button "Deny" (p12) at 16,696, 358x48px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Login details: p3, p4, p5, p6, p7
- Time left: p8, p9
- Face ID action buttons: p10, p11, p12
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

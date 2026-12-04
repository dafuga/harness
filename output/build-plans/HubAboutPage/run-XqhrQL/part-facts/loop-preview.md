Contract rows, fixed by the build before you started (design element, kind, example value):
- e74 text "Harness loop · checkout-flow"
- e76 text "Spec: customers can check out"
- e77 text "spec"
- e79 text "Failing test recorded first"
- e80 text "red"
- e82 text "Repair passes the same test"
- e83 text "green"
- e85 text "Audit, tests and screenshots"
- e86 text "proof"
- e87 text "Every change carries its own evidence."

Look, read from the approved design by script and judged by the shared tester:
- text "spec" (e77): background var(--hx-color-info-soft)
- text "red" (e80): background var(--hx-color-chip-need)
- text "green" (e83): background var(--hx-color-chip-run)
- text "proof" (e86): background var(--hx-color-primary-tint)
- e86, about 50x23px: painted yellow (hue 46)
- one box (e72) around the 10 rows from text "Harness loop · checkout-flow" (e74) to text "Every change carries its own evidence." (e87)
- a band (e75) behind the 2 rows from text "Spec: customers can check out" (e76) to text "spec" (e77): 540x51px, border-bottom 1px solid rgb(207,214,224), square corners, padding 14px 18px 14px 18px, no background of its own (rgb(242,245,250) behind it)
- a band (e78) behind the 2 rows from text "Failing test recorded first" (e79) to text "red" (e80): 540x51px, border-bottom 1px solid rgb(207,214,224), square corners, padding 14px 18px 14px 18px, no background of its own (rgb(242,245,250) behind it)
- a band (e81) behind the 2 rows from text "Repair passes the same test" (e82) to text "green" (e83): 540x51px, border-bottom 1px solid rgb(207,214,224), square corners, padding 14px 18px 14px 18px, no background of its own (rgb(242,245,250) behind it)
- a band (e84) behind the 2 rows from text "Audit, tests and screenshots" (e85) to text "proof" (e86): 540x51px, background rgb(228,232,237), border-bottom 1px solid rgb(207,214,224), square corners, padding 14px 18px 14px 18px
- 14px text: "Harness loop · checkout-flow", "Spec: customers can check out", "Failing test recorded first", "Repair passes the same test", "Audit, tests and screenshots", "Every change carries its own ..."
- 12px text: "spec", "red", "green", "proof"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e72): 542x310px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 10px
- text "red" (e80): 38x22px, background rgb(243,221,225), radius pill, padding 0px 9px 0px 9px, text rgb(161,24,31) 12px, font-weight 600, letter-spacing normal, line-height 18px (1.5)
- text "spec" (e77): 46x22px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px, font-weight 600, letter-spacing normal, line-height 18px (1.5)
- text "proof" (e86): 50x22px, background rgb(251,235,188), radius pill, padding 0px 9px 0px 9px, text rgb(107,74,0) 12px, font-weight 600, letter-spacing normal, line-height 18px (1.5)
- text "green" (e83): 52x22px, background rgb(212,238,226), radius pill, padding 0px 9px 0px 9px, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 18px (1.5)
- text "Harness loop · checkout-flow" (e74): 540x54px, border-bottom 1px solid rgb(207,214,224), square corners, padding 16px 18px 16px 18px, text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 21px (1.5)
- text "Failing test recorded first" (e79): text rgb(13,26,38) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Repair passes the same test" (e82): text rgb(13,26,38) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- text "Audit, tests and screenshots" (e85): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 21px (1.5)
- text "Spec: customers can check out" (e76): text rgb(13,26,38) 14px, font-weight 400, letter-spacing normal, line-height 21px (1.5)
- and 1 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-chip-need) = #f3dde1 (board #f8d6d7)
- text: var(--hx-color-error-ink) = #a1181f
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2400: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Harness loop · checkout-flow" (p12) at 42,451, 189x16px: 13px, font-weight 700, letter-spacing normal, line-height 20px (1.54)
- text "Spec: customers can check out" (p13) at 53,486, 198x16px: 13px, font-weight 600, letter-spacing normal, line-height 16.9px (1.3)
- text "spec" (p14) at 302,488, 27x13px: 11px, font-weight 700, letter-spacing normal, line-height 11px (1)
- text "Failing test recorded first" (p15) at 53,528, 159x16px: 13px, font-weight 600, letter-spacing normal, line-height 16.9px (1.3)
- text "red" (p16) at 310,530, 19x13px: 11px, font-weight 700, letter-spacing normal, line-height 11px (1)
- text "Repair passes the same test" (p17) at 53,570, 178x16px: 13px, font-weight 600, letter-spacing normal, line-height 16.9px (1.3)
- text "green" (p18) at 297,572, 32x13px: 11px, font-weight 700, letter-spacing normal, line-height 11px (1)
- text "Audit, tests and screenshots" (p19) at 53,612, 181x16px: 13px, font-weight 600, letter-spacing normal, line-height 16.9px (1.3)
- text "proof" (p20) at 299,614, 30x13px: 11px, font-weight 700, letter-spacing normal, line-height 11px (1)
- text "Every change carries its own evidence." (p21) at 42,650, 235x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.2px (1.4)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

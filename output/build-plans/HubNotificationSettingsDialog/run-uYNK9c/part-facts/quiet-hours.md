Contract rows, fixed by the build before you started (design element, kind, example value):
- e200 text "Quiet hours (Lisbon time)"
- e206 text "From"
- e208 text "22:00"
- e213 text "Until"
- e215 text "07:00"

Look, read from the approved design by script and judged by the shared tester:
- e201, about 18x19px: painted yellow (hue 42)
- one box (e199) around the 5 rows from text "Quiet hours (Lisbon time)" (e200) to text "07:00" (e215)
- icon beside "Quiet hours (Lisbon time) Quiet hours (Lisbon..." (e202): <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
- icon beside "22:00 22:00" (e209) and 1 more like it: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
- 14px text: "Quiet hours (Lisbon time)", "22:00", "07:00"
- 12px text: "From", "Until"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e199): 463x130px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 16px 18px 16px 18px
- text "22:00" (e208): 206x38px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(26,35,48) 14px regular
- text "07:00" (e215): 206x38px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(26,35,48) 14px regular
- text "From" (e206): text rgb(86,96,106) 12px bold
- text "Until" (e213): text rgb(86,96,106) 12px bold
- text "Quiet hours (Lisbon time)" (e200): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- background: var(--hx-gold) = #755200

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Quiet hours (Lisbon time)" (p3) at 73,197, 193x18px
- text "Until" (p6) at 37,323, 32x17px
- text "07:00" (p7) at 52,363, 44x18px
- textbox "07:00" (p7) at 37,349, 316x48px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

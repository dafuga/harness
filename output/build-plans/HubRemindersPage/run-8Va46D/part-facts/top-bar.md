Contract rows, fixed by the build before you started (design element, kind, example value):
- e50 text "Reminders"
- e56 text "Laptop overloaded"
- e60 text "3 need you"
- e65 text "2 reminders due"
- e69 text "1 login needed"

Look, read from the approved design by script and judged by the shared tester:
- text "Laptop overloaded" (e56): background var(--hx-color-primary-soft)
- text "3 need you" (e60): background var(--hx-color-error-soft)
- text "2 reminders due" (e65): background var(--hx-color-primary-soft)
- text "1 login needed" (e69): background var(--hx-color-info-soft)
- icon beside "Laptop overloaded" (e53): <svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="8" rx="1"/><path d="M6 13.5h4M8 11v2.5"/></svg>
- icon beside "3 need you" (e58): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>
- icon beside "2 reminders due" (e62): <svg viewBox="0 0 16 16"><path d="M4 11V7.5a4 4 0 0 1 8 0V11l1 1.5H3z"/><path d="M6.8 14.2a1.3 1.3 0 0 0 2.4 0"/></svg>
- icon beside "1 login needed" (e67): <svg viewBox="0 0 16 16"><path d="M9 3h3.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H9M2.5 8h7M7 5.5 9.5 8 7 10.5"/></svg>
- 18px text: "Reminders"
- 12px text: "Laptop overloaded", "3 need you", "2 reminders due", "1 login needed"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e49): 1220x63px, background rgb(242,239,227), border-bottom 1px solid rgb(207,214,224), square corners, padding 0px 32px 0px 33px
- text "3 need you" (e60): 108x32px, background rgb(253,234,235), border 1px solid rgb(222,180,183), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 12px regular
- text "1 login needed" (e69): 136x32px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 12px regular
- text "2 reminders due" (e65): 146x32px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 12px regular
- text "Laptop overloaded" (e56): 160x32px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius pill, padding 0px 12px 0px 12px, text rgb(13,26,38) 12px regular
- text "Reminders" (e50): text rgb(13,26,38) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d3dae4)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-warning-line) = #fadeb3 (board #fae4a7)
- background: var(--hx-color-error-soft) = #fdeaeb (board #fde7e8)
- border: var(--hx-color-error-line) = #deb4b7 (board #fabbbd)
- background: var(--hx-color-info-soft) = #e8f3ff (board #ebf5ff)
- border: var(--hx-color-info-line) = #b6c8db (board #c7e2ff)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Reminders" (p1) at 16,16, 113x22px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Laptop overloaded" (e56)
- text "3 need you" (e60)
- text "2 reminders due" (e65)
- text "1 login needed" (e69)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

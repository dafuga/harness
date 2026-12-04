Contract rows, fixed by the build before you started (design element, kind, example value):
- e53 text "Home"
- e59 text "Laptop overloaded"
- e63 text "3 need you"
- e68 text "2 reminders due"
- e73 text "1 login needed"

Look, read from the approved design by script and judged by the shared tester:
- text "Laptop overloaded" (e59): background var(--hx-color-primary-soft)
- text "3 need you" (e63): background var(--hx-color-error-soft)
- text "2 reminders due" (e68): background var(--hx-color-primary-soft)
- text "1 login needed" (e73): background var(--hx-color-info-soft)
- icon beside "Laptop overloaded" (e56): <svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="8" rx="1.2"/><path d="M6 14h4M8 11v3"/></svg>
- icon beside "3 need you" (e61): <svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>
- icon beside "2 reminders due" (e65): <svg viewBox="0 0 16 16"><path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z"/><path d="M6.5 14h3"/></svg>
- icon beside "1 login needed" (e70): <svg viewBox="0 0 16 16"><path d="M7 3H3.5v10H7"/><path d="M6.5 8h7M11 5.5 13.5 8 11 10.5"/></svg>
- 18px text: "Home"
- 12px text: "Laptop overloaded", "3 need you", "2 reminders due", "1 login needed"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e52): 1220x58px, border-bottom 1px solid rgb(210,214,220), square corners, padding 0px 33px 0px 33px
- text "3 need you" (e63): 108x30px, background rgb(253,234,235), border 1px solid rgb(222,180,183), radius pill, padding 0px 12px 0px 12px, text rgb(161,24,31) 12px regular
- text "1 login needed" (e73): 135x30px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 12px 0px 12px, text rgb(27,90,153) 12px regular
- text "2 reminders due" (e68): 145x30px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius pill, padding 0px 12px 0px 12px, text rgb(107,74,0) 12px regular
- text "Laptop overloaded" (e59): 159x30px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius pill, padding 0px 12px 0px 12px, text rgb(107,74,0) 12px regular
- text "Home" (e53): text rgb(13,26,38) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-primary-line) = #beb8a1
- text: var(--hx-color-primary-ink) = #6b4a00
- background: var(--hx-color-error-soft) = #fdeaeb
- border: var(--hx-color-error-line) = #deb4b7
- text: var(--hx-color-error-ink) = #a1181f
- background: var(--hx-color-info-soft) = #e8f3ff
- border: var(--hx-color-info-line) = #b6c8db
- text: var(--hx-color-info-ink) = #1b5a99

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Home" (p1) at 16,15, 63x24px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Laptop overloaded" (e59)
- text "3 need you" (e63)
- text "2 reminders due" (e68)
- text "1 login needed" (e73)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e68 text "Laptop overloaded"
- e72 text "3 need you"
- e74 text "2 reminders due"

Look, read from the approved design by script and judged by the shared tester:
- text "Laptop overloaded" (e68): background var(--hx-color-primary-soft)
- text "3 need you" (e72): background var(--hx-color-error-soft)
- text "2 reminders due" (e74): background var(--hx-color-primary-soft)
- e73, about 7x6px: painted red (hue 355)
- icon beside "Laptop overloaded Laptop overloaded" (e69): <svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>
- icon beside "2 reminders due 2 reminders due" (e75): <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>
- 13px text: "Laptop overloaded", "3 need you", "2 reminders due"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "3 need you" (e72): 116x36px, background rgb(253,234,235), border 1px solid rgb(222,180,183), radius pill, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px regular
- text "2 reminders due" (e74): 158x36px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius pill, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px regular
- text "Laptop overloaded" (e68): 173x36px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius pill, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-primary-line) = #beb8a1
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-soft) = #fdeaeb
- border: var(--hx-color-error-line) = #deb4b7
- background: var(--hx-color-error) = #ad434b

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Laptop overloaded" (e68)
- text "3 need you" (e72)
- text "2 reminders due" (e74)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

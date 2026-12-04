Contract rows, fixed by the build before you started (design element, kind, example value):
- e193 text "Scheduled tasks"
- e194 text "6 upcoming · 5 routines"
- e196 text "Schedule"
- e196 button "Schedule"
- e197 button "Close"

Content slot dialog-body: 520x871 px at 920,89 on the artboard, given by the plan.

Look, read from the approved design by script and judged by the shared tester:
- text "Schedule" (e196): background var(--hx-color-primary-soft)
- button "Schedule" (e196): background var(--hx-color-primary-soft)
- icon beside "Schedule" (e198): <svg viewBox="0 0 14 14"><path d="M3 3l8 8M11 3l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
- 18px text: "Scheduled tasks"
- 14px text: "Schedule"
- 13px text: "6 upcoming · 5 routines"
- button "Close" (e197): its box is drawn 34x34px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e190): 520x960px, background rgb(242,245,250), border-left 1px solid rgb(207,214,224), square corners
- button "Close" (e197): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Schedule" (e196): 102x34px, background rgb(252,242,212), border 1px solid rgb(190,184,161), radius 8px, padding 0px 14px 0px 14px, text rgb(107,74,0) 14px bold
- text "6 upcoming · 5 routines" (e194): text rgb(86,96,106) 13px regular
- text "Scheduled tasks" (e193): text rgb(13,26,38) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-primary-line) = #beb8a1
- text: var(--hx-color-primary-ink) = #6b4a00
- background: var(--hx-color-surface-card) = #fafcfe

At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

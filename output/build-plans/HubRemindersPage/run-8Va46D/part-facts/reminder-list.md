Contract rows, fixed by the build before you started (design element, kind, example value):
- e80 text "Run the weekly approvals"
- e82 text "Due now"
- e83 text "Atlas · Weekly"
- e94 text "Check the Birch payment balance"
- e96 text "Due now"
- e97 text "Birch · Daily"
- e108 text "Renew the Cedar test build"
- e110 text "Today 18:00"
- e111 text "Cedar"
- e122 text "Review the Delta store listing"
- e124 text "Tomorrow 09:00"
- e125 text "Delta"
- e136 text "Send the Atlas invoice"
- e138 text "Wed 2 Dec"
- e139 text "Atlas · Monthly"
- e150 text "Rotate the Birch signing key"
- e152 text "Fri 4 Dec"
- e153 text "Birch · Due Mon 7 Dec"
- e164 text "Plan the Cedar January release"
- e166 text "Mon 7 Dec"
- e167 text "Cedar"

Look, read from the approved design by script and judged by the shared tester:
- text "Due now" (e82): background var(--hx-color-primary-soft)
- text "Due now" (e96): background var(--hx-color-primary-soft)
- text "Today 18:00" (e110): background var(--hx-color-info-soft)
- text "Tomorrow 09:00" (e124): background var(--hx-color-info-soft)
- icon (e86) and 6 more like it: <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>
- icon (e89) and 6 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>
- 13px text: "Run the weekly approvals", "Check the Birch payment balance", "Renew the Cedar test build", "Review the Delta store listing", "Send the Atlas invoice", "Rotate the Birch signing key" and 1 more
- 11px text: "Due now", "Atlas · Weekly", "Birch · Daily", "Today 18:00", "Cedar", "Tomorrow 09:00" and 8 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Due now" (e82): 62x18px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Due now" (e96): 62x18px, background rgb(252,242,212), border 1px solid rgb(250,222,179), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Fri 4 Dec" (e152): 62x18px, background rgb(228,232,237), border 1px solid rgb(178,184,191), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Wed 2 Dec" (e138): 73x18px, background rgb(228,232,237), border 1px solid rgb(178,184,191), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Mon 7 Dec" (e166): 72x18px, background rgb(228,232,237), border 1px solid rgb(178,184,191), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Today 18:00" (e110): 81x18px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Tomorrow 09:00" (e124): 103x18px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Delta" (e125): text rgb(86,96,106) 11px regular
- text "Cedar" (e111): text rgb(86,96,106) 11px regular
- text "Cedar" (e167): text rgb(86,96,106) 11px regular
- and 11 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-soft) = #fcf2d4
- border: var(--hx-color-warning-line) = #fadeb3 (board #fae4a7)
- text: var(--hx-color-text-muted) = #56606a (board #5b6876)
- background: var(--hx-color-info-soft) = #e8f3ff (board #ebf5ff)
- border: var(--hx-color-info-line) = #b6c8db (board #c7e2ff)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e4e9f0)
- border: var(--hx-color-border-strong) = #b2b8bf (board #b4bfcc)

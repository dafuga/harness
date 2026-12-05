Contract rows, fixed by the build before you started (design element, kind, example value):
- e178 text "Personal"
- e179 text "4"
- e182 text "Call the garage about the service"
- e184 text "Today 17:30"
- e185 text "Car"
- e196 text "Pay the home insurance"
- e198 text "Tomorrow"
- e199 text "Due Thu 3 Dec"
- e210 text "Book the dentist"
- e212 text "Wed 2 Dec"
- e213 text "Health"
- e224 text "Order a birthday present"
- e226 text "Mon 7 Dec"
- e227 text "Family"

Look, read from the approved design by script and judged by the shared tester:
- text "Today 17:30" (e184): background var(--hx-color-info-soft)
- text "Tomorrow" (e198): background var(--hx-color-info-soft)
- one box (e176) around the 14 rows from text "Personal" (e178) to text "Family" (e227)
- icon beside "Call the garage about the service Today 17:30..." (e188) and 3 more like it: <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>
- icon beside "Call the garage about the service Today 17:30..." (e191) and 3 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>
- 13px text: "Personal", "Call the garage about the ser...", "Pay the home insurance", "Book the dentist", "Order a birthday present"
- 12px text: "4"
- 11px text: "Today 17:30", "Car", "Tomorrow", "Due Thu 3 Dec", "Wed 2 Dec", "Health" and 2 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e176): 571x469px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 8px
- text "Tomorrow" (e198): 67x18px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Wed 2 Dec" (e212): 73x18px, background rgb(228,232,237), border 1px solid rgb(178,184,191), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Mon 7 Dec" (e226): 72x18px, background rgb(228,232,237), border 1px solid rgb(178,184,191), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "Today 17:30" (e184): 81x18px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius 4px, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px regular
- text "4" (e179): text rgb(86,96,106) 12px regular
- text "Car" (e185): text rgb(86,96,106) 11px regular
- text "Health" (e213): text rgb(86,96,106) 11px regular
- text "Family" (e227): text rgb(86,96,106) 11px regular
- text "Personal" (e178): text rgb(13,26,38) 13px bold
- and 5 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d3dae4)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5b6876)
- background: var(--hx-color-info-soft) = #e8f3ff (board #ebf5ff)
- border: var(--hx-color-info-line) = #b6c8db (board #c7e2ff)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e4e9f0)
- border: var(--hx-color-border-strong) = #b2b8bf (board #b4bfcc)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Personal" (p22) at 33,446, 74x18px
- text "4" (p23) at 113,447, 8x15px
- text "Call the garage about the service" (p24) at 33,486, 234x16px
- text "Today 17:30" (p25) at 41,511, 81x14px
- text "Car" (p26) at 138,510, 22x15px
- text "Pay the home insurance" (p27) at 33,547, 169x16px
- text "Tomorrow" (p28) at 41,572, 67x14px
- text "Due Thu 3 Dec" (p29) at 124,571, 96x15px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Book the dentist" (e210)
- text "Wed 2 Dec" (e212)
- text "Health" (e213)
- text "Order a birthday present" (e224)
- text "Mon 7 Dec" (e226)
- text "Family" (e227)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

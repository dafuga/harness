Contract rows, fixed by the build before you started (design element, kind, example value):
- e200 text "Soonest first"
- e200 button "Soonest first"
- e201 text "By project"
- e201 button "By project"
- e202 text "Show done"
- e206 text "Approve the Nudge production window"
- e207 text "Nudge · Chief of Staff · Needs you"
- e208 text "overdue 20m"
- e211 text "Nudge real-call tests on staging"
- e212 text "Nudge · Grok Bot · In progress"
- e213 text "in 25m"
- e216 text "Replay spoke queues after hub restart"
- e217 text "Tracker · Tracker keeper · In progress"
- e218 text "in 1h"
- e221 text "Hub home redesign mockups"
- e222 text "Harness · Harness builder · In progress"
- e223 text "in 6h"
- e226 text "Morning brief template refresh"
- e227 text "Chief of Staff · Chief of Staff · In progress"
- e228 text "tomorrow 07:00"
- e231 text "Tunnel health check"
- e232 text "Grok box · Grok Bot · In progress"
- e233 text "tomorrow"
- e236 text "Signed desktop release pipeline"
- e237 text "Harness · Release bot · Blocked"
- e238 text "Mon"
- e241 text "Pricing FAQ copy review"
- e242 text "Website · Research · In progress"
- e243 text "Mon"
- e246 text "Carrier busy retry"
- e247 text "Nudge · Grok Bot · In progress"
- e248 text "Tue"
- e251 text "Tracker check command"
- e252 text "Tracker · Tracker keeper · In progress"
- e253 text "Wed"
- e256 text "iOS paired overview checks"
- e257 text "Harness · Harness builder · In progress"
- e258 text "Thu"
- e193 text "Work in progress"
- e194 text "12 tasks across 6 projects"
- e195 button "×"

Look, read from the approved design by script and judged by the shared tester:
- text "overdue 20m" (e208): background var(--hx-color-chip-need)
- text "in 25m" (e213): background var(--hx-color-primary-soft)
- text "in 1h" (e218): background var(--hx-color-primary-soft)
- one box (e190) around the 39 rows from text "Work in progress" (e193) to text "Thu" (e258)
- one box (e203) around the 33 rows from text "Approve the Nudge production window" (e206) to text "Thu" (e258)
- icon beside "Work in progress 12 tasks across 6 projects" (e196): <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>; 14x14px; colour var(--hx-color-text-dialog) = #1a2330
- 18px text: "Work in progress"
- 13px text: "Approve the Nudge production ...", "Nudge real-call tests on staging", "Replay spoke queues after hub...", "Hub home redesign mockups", "Morning brief template refresh", "Tunnel health check" and 5 more
- 12px text: "Soonest first", "By project", "Show done", "12 tasks across 6 projects"
- 11px text: "Nudge · Chief of Staff · Need...", "overdue 20m", "Nudge · Grok Bot · In progress", "in 25m", "Tracker · Tracker keeper · In...", "in 1h" and 16 more
- button "×" (e195): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Tue" (e248): 40x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- text "Thu" (e258): 41x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- text "Mon" (e238): 44x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- text "Mon" (e243): 44x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- text "Wed" (e253): 45x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- text "in 1h" (e218): 49x19px, background rgb(252,242,212), radius pill, padding 3px 9px 3px 9px, text rgb(107,74,0) 11px bold
- text "in 6h" (e223): 49x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- button "×" (e195): 32x32px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "in 25m" (e213): 60x19px, background rgb(252,242,212), radius pill, padding 3px 9px 3px 9px, text rgb(107,74,0) 11px bold
- text "tomorrow" (e233): 78x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px bold
- and 29 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-paused) = #444d58
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- icon: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1060: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Work in progress" (p1) at 16,34, 193x24px
- text "12 tasks across 6 projects" (p2) at 16,61, 169x15px
- text "Soonest first" (p3) at 56,110, 101x16px
- text "By project" (p4) at 244,110, 81x16px
- text "Show done" (p5) at 55,173, 80x15px
- text "Approve the Nudge production window" (p6) at 29,228, 153x34px
- text "Nudge · Chief of Staff · Needs you" (p7) at 29,266, 204x14px
- text "overdue 20m" (p8) at 262,247, 89x14px
- text "Nudge real-call tests on staging" (p9) at 29,313, 253x16px
- text "Nudge · Grok Bot · In progress" (p10) at 29,333, 181x14px
- text "in 25m" (p11) at 305,323, 46x14px
- text "Replay spoke queues after hub restart" (p12) at 29,380, 245x34px
- text "Tracker · Tracker keeper · In progress" (p13) at 29,418, 221x14px
- text "in 1h" (p14) at 317,399, 34x14px
- text "Hub home redesign mockups" (p15) at 29,465, 229x16px
- text "Harness · Harness builder · In progress" (p16) at 29,485, 232x14px
- text "in 6h" (p17) at 317,475, 34x14px
- text "Morning brief template refresh" (p18) at 29,532, 184x34px
- text "Chief of Staff · Chief of Staff · In progress" (p19) at 29,570, 190x29px
- text "tomorrow 07:00" (p20) at 243,559, 108x14px
- text "Tunnel health check" (p21) at 29,632, 158x16px
- text "Grok box · Grok Bot · In progress" (p22) at 29,652, 196x14px
- text "tomorrow" (p23) at 285,642, 66x14px
- text "Signed desktop release pipeline" (p24) at 29,699, 254x16px
- text "Harness · Release bot · Blocked" (p25) at 29,719, 189x14px
- text "Mon" (p26) at 322,709, 29x14px
- text "Pricing FAQ copy review" (p27) at 29,766, 190x16px
- text "Website · Research · In progress" (p28) at 29,786, 193x14px
- text "Carrier busy retry" (p30) at 29,832, 141x16px
- text "Tue" (p32) at 327,843, 24x14px
- text "Tracker check command" (p33) at 29,899, 190x16px
- text "Wed" (p35) at 321,910, 30x14px
- text "iOS paired overview checks" (p36) at 29,966, 217x16px
- text "Thu" (p38) at 326,976, 25x14px
- button "Soonest first" (p3) at 20,96, 173x44px
- button "By project" (p4) at 199,96, 171x44px
- button "Show done" (p5) at 16,158, 136x44px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- button "×" (e195)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Sort controls: p3, p4
- Show done toggle: p5
- Task list: p6, p7, p8, p9, p10, p11, p12, p13, p14, p15, p16, p17, p18, p19, p20, p21, p22, p23, p24, p25, p26, p27, p28, p30, p32, p33, p35, p36, p38
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

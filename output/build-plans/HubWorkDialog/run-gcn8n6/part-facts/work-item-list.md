Contract rows, fixed by the build before you started (design element, kind, example value):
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

Look, read from the approved design by script and judged by the shared tester:
- text "overdue 20m" (e208): background var(--hx-color-chip-need)
- text "in 25m" (e213): background var(--hx-color-primary-soft)
- text "in 1h" (e218): background var(--hx-color-primary-soft)
- one box (e203) around the 33 rows from text "Approve the Nudge production window" (e206) to text "Thu" (e258)
- a band (e209) behind the 3 rows from text "Nudge real-call tests on staging" (e211) to text "in 25m" (e213): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e214) behind the 3 rows from text "Replay spoke queues after hub restart" (e216) to text "in 1h" (e218): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e219) behind the 3 rows from text "Hub home redesign mockups" (e221) to text "in 6h" (e223): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e224) behind the 3 rows from text "Morning brief template refresh" (e226) to text "tomorrow 07:00" (e228): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e229) behind the 3 rows from text "Tunnel health check" (e231) to text "tomorrow" (e233): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e234) behind the 3 rows from text "Signed desktop release pipeline" (e236) to text "Mon" (e238): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e239) behind the 3 rows from text "Pricing FAQ copy review" (e241) to text "Mon" (e243): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e244) behind the 3 rows from text "Carrier busy retry" (e246) to text "Tue" (e248): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e249) behind the 3 rows from text "Tracker check command" (e251) to text "Wed" (e253): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- a band (e254) behind the 3 rows from text "iOS paired overview checks" (e256) to text "Thu" (e258): 636x52px, border-top 1px solid rgb(207,214,224), square corners, padding 10px 14px 10px 14px, no background of its own (rgb(250,252,254) behind it)
- 13px text: "Approve the Nudge production ...", "Nudge real-call tests on staging", "Replay spoke queues after hub...", "Hub home redesign mockups", "Morning brief template refresh", "Tunnel health check" and 5 more
- 11px text: "Nudge · Chief of Staff · Need...", "overdue 20m", "Nudge · Grok Bot · In progress", "in 25m", "Tracker · Tracker keeper · In...", "in 1h" and 16 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e203): 638x573px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px
- text "Tue" (e248): 40x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "Thu" (e258): 41x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "Mon" (e238): 44x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "Mon" (e243): 44x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "Wed" (e253): 45x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "in 1h" (e218): 49x19px, background rgb(252,242,212), radius pill, padding 3px 9px 3px 9px, text rgb(107,74,0) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "in 6h" (e223): 49x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "in 25m" (e213): 60x19px, background rgb(252,242,212), radius pill, padding 3px 9px 3px 9px, text rgb(107,74,0) 11px, font-weight 600, letter-spacing normal, line-height normal
- text "tomorrow" (e233): 78x19px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(68,77,88) 11px, font-weight 600, letter-spacing normal, line-height normal
- and 24 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58

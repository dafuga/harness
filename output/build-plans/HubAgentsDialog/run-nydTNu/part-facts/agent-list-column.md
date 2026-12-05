Contract rows, fixed by the build before you started (design element, kind, example value):
- e202 text "NEEDS YOU 1"
- e205 text "Chief of Staff"
- e206 text "Needs you"
- e207 text "Asks: approve the Nudge production window, S..."
- e208 text "primary Mac · Opus 5.5 · 4m"
- e210 text "WORKING 3"
- e213 text "Grok Bot"
- e214 text "Working"
- e215 text "Running Nudge real-call tests on staging"
- e216 text "the box · Sol 6.2 · 12m"
- e219 text "Harness builder"
- e220 text "Working"
- e221 text "Hub home redesign mockups"
- e222 text "M82 · Opus 5.5 · 38m"
- e225 text "Tracker keeper"
- e226 text "Working"
- e227 text "Replaying spoke queues after the hub restart"
- e228 text "the box · Terra 6.1 · 1h"
- e230 text "IDLE 1"
- e233 text "Research"
- e234 text "Idle"
- e235 text "Last: compared voice model latency"
- e236 text "primary Mac · Sonnet 5.5 · 2h"
- e238 text "OFFLINE 1"
- e241 text "Release bot"
- e242 text "Offline"
- e243 text "Last seen yesterday 18:40"
- e244 text "M82 · Haiku 5.5 · 1d"

Look, read from the approved design by script and judged by the shared tester:
- text "Working" (e214): background var(--hx-color-chip-run)
- text "Working" (e220): background var(--hx-color-chip-run)
- text "Working" (e226): background var(--hx-color-chip-run)
- one box (e203) around the 4 rows from text "Chief of Staff" (e205) to text "primary Mac · Opus 5.5 · 4m" (e208): 339x86px, background rgb(228,232,237), radius 10px, padding 11px 12px 11px 12px
- 14px text: "Chief of Staff", "Grok Bot", "Harness builder", "Tracker keeper", "Research", "Release bot"
- 13px text: "Asks: approve the Nudge produ...", "Running Nudge real-call tests...", "Hub home redesign mockups", "Replaying spoke queues after ...", "Last: compared voice model la...", "Last seen yesterday 18:40"
- 12px text: "primary Mac · Opus 5.5 · 4m", "the box · Sol 6.2 · 12m", "M82 · Opus 5.5 · 38m", "the box · Terra 6.1 · 1h", "primary Mac · Sonnet 5.5 · 2h", "M82 · Haiku 5.5 · 1d"
- 11px text: "NEEDS YOU 1", "Needs you", "WORKING 3", "Working", "IDLE 1", "Idle" and 4 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e200): 360x765px, background rgb(242,239,227), border-right 1px solid rgb(207,214,224), square corners, padding 6px 10px 10px 10px
- text "Idle" (e234): 38x21px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(51,65,79) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Offline" (e242): 55x21px, background rgb(227,230,235), radius pill, padding 3px 9px 3px 9px, text rgb(51,65,79) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Working" (e220): 63x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Working" (e226): 63x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Working" (e214): 63x21px, background rgb(212,238,226), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Needs you" (e206): 76x21px, background rgb(243,221,225), radius pill, padding 3px 9px 3px 9px, text rgb(42,26,32) 11px, font-weight 600, letter-spacing normal, line-height 15.4px (1.4)
- text "Grok Bot" (e213): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Research" (e233): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Release bot" (e241): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height normal
- and 19 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3 (board #f2f0e7)
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-need) = #f3dde1
- text: var(--hx-color-chip-need-text) = #2a1a20
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-chip-run) = #d4eee2
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-chip-grey) = #e3e6eb
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "NEEDS YOU 1" (p3) at 16,86, 91x15px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "WORKING 3" (p8) at 16,220, 80x15px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "Grok Bot" (p9) at 31,260, 68x18px: 16px, font-weight 700, letter-spacing normal, line-height 22px (1.38)
- text "Working" (p10) at 302,261, 49x15px: 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
- text "Running Nudge real-call tests on staging" (p11) at 31,286, 263x17px: 14px, font-weight 400, letter-spacing normal, line-height 20px (1.43)
- text "the box · Sol 6.2 · 12m" (p12) at 31,309, 125x15px: 12px, font-weight 400, letter-spacing normal, line-height 16px (1.33)
- text "Harness builder" (p13) at 31,362, 123x18px: 16px, font-weight 700, letter-spacing normal, line-height 22px (1.38)
- text "Hub home redesign mockups" (p15) at 31,388, 189x17px: 14px, font-weight 400, letter-spacing normal, line-height 20px (1.43)
- text "M82 · Opus 5.5 · 38m" (p16) at 31,411, 123x15px: 12px, font-weight 400, letter-spacing normal, line-height 16px (1.33)
- text "Tracker keeper" (p17) at 31,464, 116x18px: 16px, font-weight 700, letter-spacing normal, line-height 22px (1.38)
- text "Replaying spoke queues after the hub restart" (p19) at 31,490, 290x17px: 14px, font-weight 400, letter-spacing normal, line-height 20px (1.43)
- text "the box · Terra 6.1 · 1h" (p20) at 31,513, 124x15px: 12px, font-weight 400, letter-spacing normal, line-height 16px (1.33)
- text "IDLE 1" (p21) at 16,558, 42x15px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "Research" (p22) at 31,598, 72x18px: 16px, font-weight 700, letter-spacing normal, line-height 22px (1.38)
- text "Idle" (p23) at 329,599, 22x15px: 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
- text "Last: compared voice model latency" (p24) at 31,624, 232x17px: 14px, font-weight 400, letter-spacing normal, line-height 20px (1.43)
- text "primary Mac · Sonnet 5.5 · 2h" (p25) at 31,647, 166x15px: 12px, font-weight 400, letter-spacing normal, line-height 16px (1.33)
- text "OFFLINE 1" (p26) at 16,692, 69x15px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "Release bot" (p27) at 31,732, 91x18px: 16px, font-weight 700, letter-spacing normal, line-height 22px (1.38)
- text "Offline" (p28) at 311,733, 40x15px: 12px, font-weight 600, letter-spacing normal, line-height 16px (1.33)
- text "Last seen yesterday 18:40" (p29) at 31,758, 169x17px: 14px, font-weight 400, letter-spacing normal, line-height 20px (1.43)
- text "M82 · Haiku 5.5 · 1d" (p30) at 31,781, 112x15px: 12px, font-weight 400, letter-spacing normal, line-height 16px (1.33)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

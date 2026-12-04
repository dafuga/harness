Contract rows, fixed by the build before you started (design element, kind, example value):
- e253 text "Morning brief is out. One thing needs you before 09:00."
- e254 text "22:04"
- e256 text "Grok Bot finished the staging call tests: 6 of 6 passed. Approve the Nudge production window for Sat 09:00? Rollback is the previous deploy."
- e257 text "22:26"
- e259 text "What changed since the last production deploy?"
- e260 text "22:27"
- e262 text "Two commits: carrier-busy retry and a copy fix. Both have passing tests and staging call recordings."
- e263 text "22:28"

Look, read from the approved design by script and judged by the shared tester:
- text "Grok Bot finished the staging call tests: 6 o..." (e256): background var(--hx-color-primary-soft)
- 14px text: "Morning brief is out. One thi...", "Grok Bot finished the staging...", "What changed since the last p...", "Two commits: carrier-busy ret..."
- 11px text: "22:04", "22:26", "22:27", "22:28"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "What changed since the last production deploy?" (e259): 341x45px, background rgb(242,239,227), border 1px solid rgb(226,194,98), radius 12px, padding 11px 14px 11px 14px, text rgb(13,26,38) 14px regular
- text "Morning brief is out. One thing needs you bef..." (e253): 389x45px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 12px, padding 11px 14px 11px 14px, text rgb(13,26,38) 14px regular
- text "Grok Bot finished the staging call tests: 6 o..." (e256): 511x66px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 12px, padding 11px 14px 11px 14px, text rgb(13,26,38) 14px regular
- text "Two commits: carrier-busy retry and a copy fi..." (e262): 511x66px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 12px, padding 11px 14px 11px 14px, text rgb(13,26,38) 14px regular
- text "22:27" (e260): text rgb(86,96,106) 11px regular
- text "22:04" (e254): text rgb(86,96,106) 11px regular
- text "22:26" (e257): text rgb(86,96,106) 11px regular
- text "22:28" (e263): text rgb(86,96,106) 11px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- background: var(--hx-color-background) = #f2efe3 (board #eeeae0)
- border: var(--hx-color-primary-line-strong) = #e2c262

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1700: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Morning brief is out. One thing needs you bef..." (p34) at 44,924, 240x37px
- text "22:04" (p35) at 35,978, 33x15px
- text "Grok Bot finished the staging call tests: 6 o..." (p36) at 44,1042, 253x77px
- text "22:26" (p37) at 35,1136, 33x15px
- text "What changed since the last production deploy?" (p38) at 72,1187, 257x37px
- text "22:27" (p39) at 338,1241, 32x15px
- text "Two commits: carrier-busy retry and a copy fi..." (p40) at 44,1292, 245x57px
- text "22:28" (p41) at 35,1366, 33x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

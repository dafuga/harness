Contract rows, fixed by the build before you started (design element, kind, example value):
- e72 text "CS"
- e75 text "Chief of Staff"
- e76 text "Working"
- e77 text "Watching 9 sessions · Studio Mac"
- e78 text "Open chat"
- e78 button "Open chat"
- e81 text "AT"
- e84 text "Atlas"
- e85 text "Needs you"
- e86 text "Asked: approve the release candidate?"
- e87 text "Open chat"
- e87 button "Open chat"
- e90 text "BI"
- e93 text "Birch"
- e94 text "Working"
- e95 text "Writing the onboarding · Laptop"
- e96 text "Open chat"
- e96 button "Open chat"
- e99 text "CE"
- e102 text "Cedar"
- e103 text "Working"
- e104 text "Fixing the sync error · Server"
- e105 text "Open chat"
- e105 button "Open chat"
- e108 text "DE"
- e111 text "Delta"
- e112 text "Idle"
- e113 text "Last active 2 h ago"
- e114 text "Open chat"
- e114 button "Open chat"
- e117 text "RE"
- e120 text "Research"
- e121 text "Offline"
- e122 text "Laptop is asleep"
- e123 text "Open chat"
- e123 button "Open chat"

Look, read from the approved design by script and judged by the shared tester:
- text "CS" (e72): background var(--hx-color-selected)
- text "Working" (e76): background var(--hx-color-selected)
- text "AT" (e81): background var(--hx-color-background)
- text "Needs you" (e85): background var(--hx-color-background)
- text "BI" (e90): background var(--hx-color-selected)
- text "Working" (e94): background var(--hx-color-selected)
- text "CE" (e99): background var(--hx-color-selected)
- text "Working" (e103): background var(--hx-color-selected)
- one box (e70) around the 5 rows from text "CS" (e72) to button "Open chat" (e78): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- one box (e79) around the 5 rows from text "AT" (e81) to button "Open chat" (e87): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- one box (e88) around the 5 rows from text "BI" (e90) to button "Open chat" (e96): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- one box (e97) around the 5 rows from text "CE" (e99) to button "Open chat" (e105): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- one box (e106) around the 5 rows from text "DE" (e108) to button "Open chat" (e114): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- one box (e115) around the 5 rows from text "RE" (e117) to button "Open chat" (e123): 376x130px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 10px, padding 16px 16px 16px 16px
- 13px text: "Chief of Staff", "Open chat", "Atlas", "Birch", "Cedar", "Delta" and 6 more
- 12px text: "CS", "Watching 9 sessions · Studio Mac", "AT", "Asked: approve the release ca...", "BI", "Writing the onboarding · Laptop" and 6 more
- 11px text: "Working", "Needs you", "Idle", "Offline"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Idle" (e112): 44x18px, background rgb(228,232,237), radius pill, padding 0px 7px 0px 7px, text rgb(86,96,106) 11px, font-weight 500, letter-spacing normal, line-height 14.3px (1.3)
- text "Offline" (e121): 60x18px, background rgb(228,232,237), radius pill, padding 0px 7px 0px 7px, text rgb(86,96,106) 11px, font-weight 500, letter-spacing normal, line-height 14.3px (1.3)
- text "Working" (e76): 68x18px, background rgb(236,237,238), radius pill, padding 0px 7px 0px 7px, text rgb(12,102,69) 11px, font-weight 500, letter-spacing normal, line-height 14.3px (1.3)
- text "Working" (e94): 68x18px, background rgb(236,237,238), radius pill, padding 0px 7px 0px 7px, text rgb(12,102,69) 11px, font-weight 500, letter-spacing normal, line-height 14.3px (1.3)
- text "Working" (e103): 68x18px, background rgb(236,237,238), radius pill, padding 0px 7px 0px 7px, text rgb(12,102,69) 11px, font-weight 500, letter-spacing normal, line-height 14.3px (1.3)
- text "CS" (e72): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 15.6px (1.3)
- text "AT" (e81): 36x36px, background rgb(242,239,227), border 1px solid rgb(190,184,161), radius pill, text rgb(143,67,0) 12px, font-weight 600, letter-spacing normal, line-height 15.6px (1.3)
- text "BI" (e90): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 15.6px (1.3)
- text "CE" (e99): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 15.6px (1.3)
- text "DE" (e108): 36x36px, background rgb(228,232,237), border 1px solid rgb(210,214,220), radius pill, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 15.6px (1.3)
- and 20 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-selected) = #ecedee (board #dde9e5)
- border: var(--hx-color-success-line) = #a7ccc1 (board #9ec2b5)
- text: var(--hx-color-success-ink) = #0c6645
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #505c69)
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- background: var(--hx-color-background) = #f2efe3 (board #efe4db)
- border: var(--hx-color-primary-line) = #beb8a1 (board #d2b499)
- text: var(--hx-color-warning) = #8f4300
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e4e9f0)
- border: var(--hx-color-border) = #d2d6dc (board #d5dbe3)
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "CS" (p8) at 42,161, 18x16px: 13px, font-weight 700, letter-spacing normal, line-height 13px (1)
- text "Chief of Staff" (p9) at 81,149, 97x18px: 15px, font-weight 700, letter-spacing normal, line-height 22px (1.47)
- text "Working" (p10) at 206,150, 49x15px: 12px, font-weight 600, letter-spacing normal, line-height 12px (1)
- text "Watching 9 sessions · Studio Mac" (p11) at 81,173, 204x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "Open chat" (p12) at 157,214, 76x18px: 15px, font-weight 700, letter-spacing normal, line-height normal
- text "AT" (p13) at 43,304, 16x16px: 13px, font-weight 700, letter-spacing normal, line-height 13px (1)
- text "Atlas" (p14) at 81,292, 37x18px: 15px, font-weight 700, letter-spacing normal, line-height 22px (1.47)
- text "Needs you" (p15) at 146,293, 63x15px: 12px, font-weight 600, letter-spacing normal, line-height 12px (1)
- text "Asked: approve the release candidate?" (p16) at 81,316, 234x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "BI" (p18) at 45,446, 13x16px: 13px, font-weight 700, letter-spacing normal, line-height 13px (1)
- text "Birch" (p19) at 81,434, 38x18px: 15px, font-weight 700, letter-spacing normal, line-height 22px (1.47)
- text "Writing the onboarding · Laptop" (p21) at 81,458, 192x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
- text "CE" (p23) at 42,589, 18x16px: 13px, font-weight 700, letter-spacing normal, line-height 13px (1)
- text "Cedar" (p24) at 81,577, 44x18px: 15px, font-weight 700, letter-spacing normal, line-height 22px (1.47)
- text "Fixing the sync error · Server" (p26) at 81,601, 174x16px: 13px, font-weight 400, letter-spacing normal, line-height 18px (1.38)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Delta" (e111)
- text "Idle" (e112)
- text "Last active 2 h ago" (e113)
- text "Research" (e120)
- text "Offline" (e121)
- text "Laptop is asleep" (e122)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

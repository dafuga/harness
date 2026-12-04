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
- text "AT" (e81): background var(--hx-color-background)
- text "BI" (e90): background var(--hx-color-selected)
- text "Working" (e94): background var(--hx-color-selected)
- text "CE" (e99): background var(--hx-color-selected)
- one box (e70) around the 5 rows from text "CS" (e72) to button "Open chat" (e78)
- one box (e79) around the 5 rows from text "AT" (e81) to button "Open chat" (e87)
- one box (e88) around the 5 rows from text "BI" (e90) to button "Open chat" (e96)
- one box (e97) around the 5 rows from text "CE" (e99) to button "Open chat" (e105)
- one box (e106) around the 5 rows from text "DE" (e108) to button "Open chat" (e114)
- one box (e115) around the 5 rows from text "RE" (e117) to button "Open chat" (e123)
- 13px text: "Open chat", "Atlas", "Birch", "Cedar", "Research" and 4 more
- 12px text: "CS", "Watching 9 sessions · Studio Mac", "AT", "Asked: approve the release ca...", "BI", "Writing the onboarding · Laptop" and 6 more
- 11px text: "Working"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Look not read by script: look was not read by script for e75, e76, e85, e103, e111, e112, e121 (e75 is at 317,173 85x18 in the plan and at 317,173 84x18 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Style, read from the approved design by script and judged by the shared tester:
- text "Working" (e94): 68x18px, background rgb(236,237,238), radius pill, padding 0px 7px 0px 7px, text rgb(12,102,69) 11px regular
- text "CS" (e72): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px bold
- text "AT" (e81): 36x36px, background rgb(242,239,227), border 1px solid rgb(190,184,161), radius pill, text rgb(143,67,0) 12px bold
- text "BI" (e90): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px bold
- text "CE" (e99): 36x36px, background rgb(236,237,238), border 1px solid rgb(167,204,193), radius pill, text rgb(12,102,69) 12px bold
- text "DE" (e108): 36x36px, background rgb(228,232,237), border 1px solid rgb(210,214,220), radius pill, text rgb(51,65,79) 12px bold
- text "RE" (e117): 36x36px, background rgb(228,232,237), border 1px solid rgb(210,214,220), radius pill, text rgb(51,65,79) 12px bold
- text "Open chat" (e78): 342x42px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 13px regular
- text "Open chat" (e87): 342x42px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 13px regular
- text "Open chat" (e96): 342x42px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 13px regular
- and 13 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-selected) = #ecedee (board #dde9e5)
- border: var(--hx-color-success-line) = #a7ccc1 (board #9ec2b5)
- text: var(--hx-color-success-ink) = #0c6645
- text: var(--hx-color-text-muted) = #56606a (board #505c69)
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-background) = #f2efe3 (board #efe4db)
- border: var(--hx-color-primary-line) = #beb8a1 (board #d2b499)
- text: var(--hx-color-warning) = #8f4300
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e4e9f0)
- border: var(--hx-color-border) = #d2d6dc (board #d5dbe3)
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "CS" (p8) at 42,161, 18x16px
- text "Chief of Staff" (p9) at 81,148, 97x19px
- text "Working" (p10) at 206,150, 49x15px
- text "Watching 9 sessions · Studio Mac" (p11) at 81,173, 207x16px
- text "Open chat" (p12) at 157,214, 76x19px
- text "AT" (p13) at 42,304, 18x16px
- text "Atlas" (p14) at 81,291, 38x19px
- text "Needs you" (p15) at 147,293, 61x15px
- text "Asked: approve the release candidate?" (p16) at 81,316, 238x16px
- text "BI" (p18) at 45,446, 12x16px
- text "Birch" (p19) at 81,433, 38x19px
- text "Writing the onboarding · Laptop" (p21) at 81,458, 194x16px
- text "CE" (p23) at 42,589, 18x16px
- text "Cedar" (p24) at 81,576, 44x19px
- text "Fixing the sync error · Server" (p26) at 81,601, 178x16px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Delta" (e111)
- text "Idle" (e112)
- text "Last active 2 h ago" (e113)
- text "Research" (e120)
- text "Offline" (e121)
- text "Laptop is asleep" (e122)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

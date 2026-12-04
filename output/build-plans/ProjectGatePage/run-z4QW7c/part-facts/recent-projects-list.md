Contract rows, fixed by the build before you started (design element, kind, example value):
- e57 text "Recent projects"
- e58 text "Project Overview"
- e58 button "Project Overview"
- e61 text "Harness"
- e62 text "~/projects/harness"
- e65 text "opened 23:40"
- e69 text "Fluora"
- e72 text "On this device"
- e73 text "opened yesterday"
- e77 text "BuildFlexity"
- e80 text "On this device"
- e81 text "opened 1 Dec"
- e85 text "Elan"
- e88 text "Not on this device"
- e91 text "Clone"
- e91 button "Clone"
- e94 text "Nudge"
- e97 text "Not on this device"
- e100 text "Clone"
- e100 button "Clone"

Look, read from the approved design by script and judged by the shared tester:
- text "On this device" (e72): background var(--hx-color-success-soft)
- text "On this device" (e80): background var(--hx-color-success-soft)
- one box (e55) around the 17 rows from text "Recent projects" (e57) to button "Clone" (e100)
- 15px text: "Recent projects", "Harness", "Fluora", "BuildFlexity", "Elan", "Nudge"
- 13px text: "Project Overview", "~/projects/harness", "opened 23:40", "opened yesterday", "opened 1 Dec", "Not on this device" and 3 more
- 12px text: "On this device"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e55): 796x343px, background rgb(242,245,250), border 1px solid rgb(212,218,227), radius 12px
- text "Clone" (e91): 58x28px, background rgb(242,245,250), border 1px solid rgb(183,193,207), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 13px bold
- text "Clone" (e100): 58x28px, background rgb(242,245,250), border 1px solid rgb(183,193,207), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 13px bold
- text "On this device" (e80): 102x23px, background rgb(210,239,225), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 12px bold
- text "On this device" (e72): 102x23px, background rgb(210,239,225), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 12px bold
- text "Not on this device" (e88): text rgb(90,102,116) 13px regular
- text "Not on this device" (e97): text rgb(90,102,116) 13px regular
- text "Project Overview" (e58): text rgb(27,90,153) 13px regular
- text "opened 23:40" (e65): text rgb(51,65,79) 13px regular
- text "opened yesterday" (e73): text rgb(51,65,79) 13px regular
- and 8 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Harness" (p1) at 58,28, 107x33px
- text "Recent projects" (p5) at 33,265, 125x20px
- text "Project Overview" (p6) at 242,266, 115x17px
- text "~/projects/harness" (p8) at 33,342, 113x16px
- text "opened 23:40" (p9) at 156,342, 85x16px
- text "Fluora" (p10) at 33,386, 47x18px
- text "On this device" (p11) at 41,415, 84x15px
- text "opened yesterday" (p12) at 143,415, 108x16px
- text "BuildFlexity" (p13) at 33,461, 88x18px
- text "opened 1 Dec" (p15) at 143,490, 83x16px
- text "Elan" (p16) at 33,536, 32x18px
- text "Not on this device" (p17) at 41,565, 106x15px
- text "Nudge" (p19) at 33,611, 50x18px
- button "Project Overview" (p6) at 230,253, 139x44px
- button "Harness ~/projects/harness opened 23:40" (p28) at 33,301, 304x70px
- button "Fluora On this device opened yesterday" (p29) at 33,372, 304x74px
- button "BuildFlexity On this device opened 1 Dec" (p30) at 33,447, 304x74px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

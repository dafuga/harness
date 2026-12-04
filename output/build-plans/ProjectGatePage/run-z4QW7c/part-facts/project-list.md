Contract rows, fixed by the build before you started (design element, kind, example value):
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
- 15px text: "Harness", "Fluora", "BuildFlexity", "Elan", "Nudge"
- 13px text: "~/projects/harness", "opened 23:40", "opened yesterday", "opened 1 Dec", "Not on this device", "Clone" and 2 more
- 12px text: "On this device"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Clone" (e91): 58x28px, background rgb(242,245,250), border 1px solid rgb(183,193,207), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 13px bold
- text "Clone" (e100): 58x28px, background rgb(242,245,250), border 1px solid rgb(183,193,207), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 13px bold
- text "On this device" (e80): 102x23px, background rgb(210,239,225), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 12px bold
- text "On this device" (e72): 102x23px, background rgb(210,239,225), radius pill, padding 3px 9px 3px 9px, text rgb(12,102,69) 12px bold
- text "Not on this device" (e88): text rgb(90,102,116) 13px regular
- text "Not on this device" (e97): text rgb(90,102,116) 13px regular
- text "opened 23:40" (e65): text rgb(51,65,79) 13px regular
- text "opened yesterday" (e73): text rgb(51,65,79) 13px regular
- text "opened 1 Dec" (e81): text rgb(51,65,79) 13px regular
- text "~/projects/harness" (e62): text rgb(90,102,116) 13px regular
- and 5 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

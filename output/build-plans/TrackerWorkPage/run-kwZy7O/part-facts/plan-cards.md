Contract rows, fixed by the build before you started (design element, kind, example value):
- e78 text "Hub Plans page build"
- e78 button "Hub Plans page build"
- e79 text "Waiting for approval"
- e81 text "Harness"
- e84 text "updated 3 Dec, 09:14"
- e88 text "0/6"
- e90 text "Plan list with status filters"
- e93 text "Plan detail side panel"
- e96 text "Approve and start buttons"
- e99 text "Show 6 steps"
- e99 button "Show 6 steps"
- e105 text "Vault import flow"
- e105 button "Vault import flow"
- e106 text "Approved"
- e108 text "BuildFlexity"
- e111 text "updated 2 Dec, 18:20"
- e112 text "starts 22:00"
- e119 text "0/3"
- e121 text "Choose the Vault export file"
- e124 text "Map fields to login records"
- e127 text "Show the duplicate check result"

Look, read from the approved design by script and judged by the shared tester:
- text "Waiting for approval" (e79): background var(--hx-color-warning-soft)
- text "Approved" (e106): background var(--hx-color-success-soft)
- e87, about 465x7px: painted green (hue 163)
- one box (e75) around the 9 rows from text "Hub Plans page build" (e78) to button "Show 6 steps" (e99)
- one box (e102) around the 9 rows from text "Vault import flow" (e105) to text "Show the duplicate check result" (e127)
- icon beside "Harness Harness" (e82) and 1 more like it: <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.6h5a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "Plan list with status filters Plan list with ..." (e91) and 5 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>
- icon beside "Show 6 steps Show 6 steps" (e100): <svg viewBox="0 0 16 16"><path d="M3.5 6 8 10.5 12.5 6"/></svg>
- icon beside "starts 22:00 starts 22:00" (e113): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.3l2.1 1.3"/></svg>
- 15px text: "Hub Plans page build", "Vault import flow"
- 13px text: "Plan list with status filters", "Plan detail side panel", "Approve and start buttons", "Choose the Vault export file", "Map fields to login records", "Show the duplicate check result"
- 12px text: "Waiting for approval", "Harness", "updated 3 Dec, 09:14", "0/6", "Show 6 steps", "Approved" and 4 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Approved" (e106): 77x22px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius pill, padding 0px 9px 0px 9px, text rgb(12,102,69) 12px bold
- text "Harness" (e81): 83x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "BuildFlexity" (e108): 102x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Waiting for approval" (e79): 139x22px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 0px 9px 0px 9px, text rgb(110,76,18) 12px bold
- text "Show 6 steps" (e99): 119x28px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 12px bold
- text "0/6" (e88): text rgb(59,70,80) 12px bold
- text "0/3" (e119): text rgb(59,70,80) 12px bold
- text "starts 22:00" (e112): text rgb(86,96,106) 12px regular
- text "updated 2 Dec, 18:20" (e111): text rgb(86,96,106) 12px regular
- text "updated 3 Dec, 09:14" (e84): text rgb(86,96,106) 12px regular
- and 8 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2000: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

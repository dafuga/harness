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

Look, read from the approved design by script and judged by the shared tester:
- text "Waiting for approval" (e79): background var(--hx-color-warning-soft)
- e87, about 465x7px: painted green (hue 163)
- one box (e75) around the 9 rows from text "Hub Plans page build" (e78) to button "Show 6 steps" (e99)
- icon beside "Harness Harness" (e82): <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.6h5a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "Plan list with status filters Plan list with ..." (e91) and 2 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>
- icon beside "Show 6 steps Show 6 steps" (e100): <svg viewBox="0 0 16 16"><path d="M3.5 6 8 10.5 12.5 6"/></svg>
- 15px text: "Hub Plans page build"
- 13px text: "Plan list with status filters", "Plan detail side panel", "Approve and start buttons"
- 12px text: "Waiting for approval", "Harness", "updated 3 Dec, 09:14", "0/6", "Show 6 steps"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e75): 543x254px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 12px, padding 16px 16px 16px 16px
- text "Harness" (e81): 83x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Waiting for approval" (e79): 137x22px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 0px 9px 0px 9px, text rgb(110,76,18) 12px bold
- text "Show 6 steps" (e99): 118x28px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 8px, padding 0px 10px 0px 10px, text rgb(13,26,38) 12px bold
- text "0/6" (e88): text rgb(59,70,80) 12px bold
- text "updated 3 Dec, 09:14" (e84): text rgb(86,96,106) 12px regular
- text "Hub Plans page build" (e78): text rgb(13,26,38) 15px bold
- text "Plan detail side panel" (e93): text rgb(59,70,80) 13px regular
- text "Approve and start buttons" (e96): text rgb(59,70,80) 13px regular
- text "Plan list with status filters" (e90): text rgb(59,70,80) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-warning-soft) = #fdf3e4
- border: var(--hx-color-warning-line) = #fadeb3
- text: var(--hx-color-warning-ink) = #6e4c12
- text: var(--hx-color-text-supporting) = #3b4650
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface) = #f2f5fa

Contract rows, fixed by the build before you started (design element, kind, example value):
- e77 text "Mechanics"
- e78 text "Rules the game follows in every view. Editing them never changes the checkpoints."
- e79 text "Add mechanic"
- e79 button "Add mechanic"
- e85 text "Title"
- e87 text "Movement and collision"
- e87 textbox "Movement and collision"
- e88 text "movement"
- e89 text "Remove"
- e89 button "Remove"
- e93 text "Description"
- e94 text "Move independently from the view. Collect the key before passing the door."
- e94 textbox "Move independently from the view. Collect the key before passing the door."
- e97 text "Inputs"
- e99 text "x, y, choice"
- e101 text "Events"
- e103 text "key-collected, door-opened"

Look, read from the approved design by script and judged by the shared tester:
- one box (e82) around the 10 rows from text "Title" (e85) to text "key-collected, door-opened" (e103)
- icon beside "Add mechanic Add mechanic" (e80): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>
- icon beside "Remove Remove" (e90): <svg viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5"/></svg>
- 18px text: "Mechanics"
- 15px text: "Movement and collision"
- 13px text: "Rules the game follows in eve...", "Add mechanic", "Remove", "Move independently from the v..."
- 12px text: "Title", "Description", "Inputs", "x, y, choice", "Events", "key-collected, door-opened"
- 11px text: "movement"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "movement" (e88): 72x21px, background rgb(228,232,237), radius pill, padding 3px 8px 3px 8px, text rgb(86,96,106) 11px regular
- text "x, y, choice" (e99): 85x26px, background rgb(228,232,237), border 1px solid rgb(207,214,224), radius pill, padding 0px 10px 0px 10px, text rgb(13,26,38) 12px regular
- text "Remove" (e89): 102x38px, border 1px solid rgb(207,214,224), radius 8px, padding 0px 14px 0px 14px, text rgb(51,65,79) 13px bold
- text "key-collected, door-opened" (e103): 180x26px, background rgb(228,232,237), border 1px solid rgb(207,214,224), radius pill, padding 0px 10px 0px 10px, text rgb(13,26,38) 12px regular
- text "Add mechanic" (e79): 142x38px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "Movement and collision" (e87): 460x38px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px, padding 0px 12px 0px 12px, text rgb(13,26,38) 15px bold
- text "Move independently from the view. Collect the..." (e94): 1114x60px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px, padding 10px 12px 10px 12px, text rgb(51,65,79) 13px regular
- text "Inputs" (e97): text rgb(51,65,79) 12px bold
- text "Events" (e101): text rgb(51,65,79) 12px bold
- text "Rules the game follows in every view. Editing..." (e78): text rgb(86,96,106) 13px regular
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1120: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Rules the game follows in every view. Editing..." (p10) at 16,387, 324x37px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

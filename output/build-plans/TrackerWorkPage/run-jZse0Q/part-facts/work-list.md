Contract rows, fixed by the build before you started (design element, kind, example value):
- e201 text "Harness UI Work - drawing missing screens"
- e203 text "Harness"
- e206 text "dcnuc3"
- e210 text "Opus"
- e214 text "42 min"
- e223 text "Lists build - part 3 of 7"
- e225 text "Harness"
- e228 text "dcnuc3"
- e232 text "18 min"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Harness UI Work - drawing missing screens Har..." (e197) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5"/></svg>
- icon beside "Harness Harness" (e204) and 1 more like it: <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.6h5a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "dcnuc3 dcnuc3" (e207) and 1 more like it: <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1.3"/><path d="M6 13.5h4M8 11v2.5"/></svg>
- icon beside "Opus Opus" (e211): <svg viewBox="0 0 16 16"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5"/><path d="M6.5 2.5v2M9.5 2.5v2M6.5 11.5v2M9.5 11.5v2M2.5 6.5h2M2.5 9.5h2M11.5 6.5h2M11.5 9.5h2"/></svg>
- icon beside "42 min 42 min" (e215) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.3l2.1 1.3"/></svg>
- 14px text: "Harness UI Work - drawing mis...", "Lists build - part 3 of 7"
- 13px text: "42 min", "18 min"
- 12px text: "Harness", "dcnuc3", "Opus"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Harness" (e203): 83x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Harness" (e225): 83x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Opus" (e210): text rgb(86,96,106) 12px regular
- text "dcnuc3" (e206): text rgb(86,96,106) 12px regular
- text "dcnuc3" (e228): text rgb(86,96,106) 12px regular
- text "42 min" (e214): text rgb(13,26,38) 13px bold
- text "18 min" (e232): text rgb(13,26,38) 13px bold
- text "Harness UI Work - drawing missing screens" (e201): text rgb(13,26,38) 14px bold
- text "Lists build - part 3 of 7" (e223): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text-supporting) = #3b4650
- text: var(--hx-color-text-muted) = #56606a

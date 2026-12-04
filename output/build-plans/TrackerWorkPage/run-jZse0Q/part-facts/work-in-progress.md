Contract rows, fixed by the build before you started (design element, kind, example value):
- e190 text "Work in progress"
- e191 text "2"
- e192 text "Soonest to finish first"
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
- text "2" (e191): background var(--hx-color-primary-wash)
- one box (e188) around the 12 rows from text "Work in progress" (e190) to text "18 min" (e232)
- icon beside "Soonest to finish first Soonest to finish first" (e193): <svg viewBox="0 0 16 16"><path d="M4.5 2.5v11M2.8 11.8l1.7 1.7 1.7-1.7M11.5 13.5v-11M9.8 4.2l1.7-1.7 1.7 1.7"/></svg>
- icon beside "Harness UI Work - drawing missing screens Har..." (e197) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5"/></svg>
- icon beside "Harness Harness" (e204) and 1 more like it: <svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.6h5a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>
- icon beside "dcnuc3 dcnuc3" (e207) and 1 more like it: <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1.3"/><path d="M6 13.5h4M8 11v2.5"/></svg>
- icon beside "Opus Opus" (e211): <svg viewBox="0 0 16 16"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5"/><path d="M6.5 2.5v2M9.5 2.5v2M6.5 11.5v2M9.5 11.5v2M2.5 6.5h2M2.5 9.5h2M11.5 6.5h2M11.5 9.5h2"/></svg>
- icon beside "42 min 42 min" (e215) and 1 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.3l2.1 1.3"/></svg>
- 16px text: "Work in progress"
- 14px text: "Harness UI Work - drawing mis...", "Lists build - part 3 of 7"
- 13px text: "42 min", "18 min"
- 12px text: "2", "Soonest to finish first", "Harness", "dcnuc3", "Opus" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e188): 1144x242px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 14px, padding 18px 20px 20px 20px
- text "2" (e191): 22x20px, background rgb(253,247,227), radius pill, padding 0px 7px 0px 7px, text rgb(107,74,0) 12px bold
- text "Harness" (e203): 83x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Harness" (e225): 83x22px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 6px, padding 0px 8px 0px 8px, text rgb(59,70,80) 12px regular
- text "Opus" (e210): text rgb(86,96,106) 12px regular
- text "dcnuc3" (e206): text rgb(86,96,106) 12px regular
- text "dcnuc3" (e228): text rgb(86,96,106) 12px regular
- text "42 min" (e214): text rgb(13,26,38) 13px bold
- text "18 min" (e232): text rgb(13,26,38) 13px bold
- text "Work in progress" (e190): text rgb(13,26,38) 16px bold
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-wash) = #fdf7e3
- text: var(--hx-color-primary-ink) = #6b4a00
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-background) = #f2efe3
- text: var(--hx-color-text-supporting) = #3b4650

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2000: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Work in progress" (p50) at 16,1395, 142x20px
- text "Soonest to finish first" (p52) at 36,1429, 131x16px
- text "Harness UI Work - drawing missing screens" (p53) at 31,1471, 195x39px
- text "Opus" (p56) at 234,1522, 30x15px
- text "42 min" (p57) at 308,1473, 51x19px
- text "Lists build - part 3 of 7" (p58) at 31,1582, 162x19px
- text "18 min" (p61) at 308,1584, 51x19px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

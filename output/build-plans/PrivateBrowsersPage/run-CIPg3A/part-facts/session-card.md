Contract rows, fixed by the build before you started (design element, kind, example value):
- e59 text "openai.com - Sign in"
- e64 text "daniel-primary-mbp"
- e66 text "Task"
- e67 text "Rotate OpenAI key"
- e69 text "live"
- e72 text "Started"
- e73 text "23:41"
- e74 text "Open viewer"
- e74 button "Open viewer"

Look, read from the approved design by script and judged by the shared tester:
- text "live" (e69): background var(--hx-color-success-soft)
- e70, about 6x7px: painted green (hue 158)
- one box (e54) around the 8 rows from text "openai.com - Sign in" (e59) to button "Open viewer" (e74)
- icon beside "openai.com - Sign in" (e56): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c2 2.2 2 8.8 0 11M8 2.5c-2 2.2-2 8.8 0 11"/></svg>
- icon beside "daniel-primary-mbp" (e61): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1.5"/><path d="M6 13.5h4M8 11v2.5"/></svg>
- icon beside "Open viewer Open viewer" (e75): <svg viewBox="0 0 16 16"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"/><circle cx="8" cy="8" r="2"/></svg>
- 14px text: "openai.com - Sign in", "daniel-primary-mbp", "Rotate OpenAI key", "23:41"
- 13px text: "Open viewer"
- 12px text: "Task", "live", "Started"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e54): 1148x73px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px, padding 16px 20px 16px 20px
- text "live" (e69): 54x25px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px bold
- text "Open viewer" (e74): 131x34px, background rgb(242,239,227), border 1px solid rgb(178,184,191), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "Started" (e72): text rgb(86,96,106) 12px regular
- text "23:41" (e73): text rgb(13,26,38) 14px bold
- text "daniel-primary-mbp" (e64): text rgb(13,26,38) 14px regular
- text "openai.com - Sign in" (e59): text rgb(13,26,38) 14px bold
- text "Task" (e66): text rgb(86,96,106) 12px regular
- text "Rotate OpenAI key" (e67): text rgb(13,26,38) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-success-soft) = #daf7ed
- border: var(--hx-color-success-line) = #a7ccc1
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border-strong) = #b2b8bf
- background: var(--hx-color-chip-run-text) = #0c6645

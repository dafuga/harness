Contract rows, fixed by the build before you started (design element, kind, example value):
- e215 text "Case"
- e217 text "Behaviour"
- e219 text "Retry"
- e221 text "New question"
- e223 text "One push per open question"
- e225 text "3 tries"
- e227 text "Answered"
- e229 text "Pending push is cancelled"
- e231 text "None"
- e233 text "Phone offline"
- e235 text "Held by the platform for 24h"
- e237 text "Platform"

Look, read from the approved design by script and judged by the shared tester:
- one box (e213) around the 12 rows from text "Case" (e215) to text "Platform" (e237)
- 13px text: "New question", "One push per open question", "3 tries", "Answered", "Pending push is cancelled", "None" and 3 more
- 12px text: "Case", "Behaviour", "Retry"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- this part (e213): 530x151px, background rgb(250,252,254), border 1px solid rgb(201,196,172), radius 8px
- text "Retry" (e219): text rgb(26,35,48) 12px bold
- text "3 tries" (e225): text rgb(26,35,48) 13px regular
- text "None" (e231): text rgb(26,35,48) 13px regular
- text "Platform" (e237): text rgb(26,35,48) 13px regular
- text "Case" (e215): text rgb(26,35,48) 12px bold
- text "New question" (e221): text rgb(26,35,48) 13px regular
- text "Answered" (e227): text rgb(26,35,48) 13px regular
- text "Phone offline" (e233): text rgb(26,35,48) 13px regular
- text "Behaviour" (e217): text rgb(26,35,48) 12px bold
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-dialog) = #1a2330

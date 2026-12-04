Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 text "Notification service"
- e199 text "Sample spec. A session that needs a decision sends one push to the owner’s phone. The push carries an item id, never message text."
- e200 text "Flow"
- e202 text "Session"
- e205 text "Queue"
- e208 text "Sender"
- e211 text "Phone"
- e212 text "Delivery rules"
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
- e238 text "Cost"
- e239 text "Runs within the free tier at the expected volume of under 200 pushes a day."
- e240 text "Out of scope"
- e242 text "Email and SMS"
- e243 text "Quiet hours"

Look, read from the approved design by script and judged by the shared tester:
- one box (e197) around the 25 rows from text "Notification service" (e198) to text "Quiet hours" (e243)
- one box (e213) around the 12 rows from text "Case" (e215) to text "Platform" (e237)
- icon beside "Session Queue Sender Phone" (e203) and 2 more like it: <svg width="20" height="12" viewBox="0 0 20 12"><path d="M0 6H17M12 1L18 6L12 11" fill="none" stroke="var(--muted)" stroke-width="1.5"/></svg>; 20x12px; colour var(--hx-color-text-muted) = #56606a
- 20px text: "Notification service"
- 14px text: "Flow", "Delivery rules", "Cost", "Out of scope"
- 13px text: "Sample spec. A session that n...", "Session", "Queue", "Sender", "Phone", "New question" and 11 more
- 12px text: "Case", "Behaviour", "Retry"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e197): 580x562px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 22px 24px 22px 24px
- text "Session" (e202): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Queue" (e205): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Sender" (e208): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Phone" (e211): 106x41px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 8px, padding 10px 8px 10px 8px, text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height 18.9px (1.45)
- text "Retry" (e219): text rgb(26,35,48) 12px, font-weight 700, letter-spacing normal, line-height 17.4px (1.45)
- text "3 tries" (e225): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "None" (e231): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Platform" (e237): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Case" (e215): text rgb(26,35,48) 12px, font-weight 700, letter-spacing normal, line-height 17.4px (1.45)
- and 16 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

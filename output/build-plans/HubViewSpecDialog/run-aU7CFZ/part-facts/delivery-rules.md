Contract rows, fixed by the build before you started (design element, kind, example value):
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

Look, read from the approved design by script and judged by the shared tester:
- one box (e213) around the 12 rows from text "Case" (e215) to text "Platform" (e237)
- 14px text: "Delivery rules"
- 13px text: "New question", "One push per open question", "3 tries", "Answered", "Pending push is cancelled", "None" and 3 more
- 12px text: "Case", "Behaviour", "Retry"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token.

Style, read from the approved design by script and judged by the shared tester:
- text "Retry" (e219): text rgb(26,35,48) 12px, font-weight 700, letter-spacing normal, line-height 17.4px (1.45)
- text "3 tries" (e225): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "None" (e231): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Platform" (e237): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Case" (e215): text rgb(26,35,48) 12px, font-weight 700, letter-spacing normal, line-height 17.4px (1.45)
- text "New question" (e221): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Answered" (e227): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Phone offline" (e233): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Behaviour" (e217): text rgb(26,35,48) 12px, font-weight 700, letter-spacing normal, line-height 17.4px (1.45)
- text "One push per open question" (e223): text rgb(26,35,48) 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- and 3 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1500: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Delivery rules" (p10) at 16,298, 106x18px: 16px, font-weight 700, letter-spacing normal, line-height 23.2px (1.45)
- text "Case" (p11) at 29,337, 32x16px: 13px, font-weight 700, letter-spacing normal, line-height 18.9px (1.45)
- text "Behaviour" (p12) at 136,337, 65x16px: 13px, font-weight 700, letter-spacing normal, line-height 18.9px (1.45)
- text "Retry" (p13) at 288,337, 35x16px: 13px, font-weight 700, letter-spacing normal, line-height 18.9px (1.45)
- text "New question" (p14) at 29,387, 83x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "One push per open question" (p15) at 136,377, 115x35px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "3 tries" (p16) at 288,387, 38x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Answered" (p17) at 29,445, 60x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Pending push is cancelled" (p18) at 136,436, 96x35px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "None" (p19) at 288,445, 32x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Phone offline" (p20) at 29,504, 80x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Held by the platform for 24h" (p21) at 136,494, 124x35px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
- text "Platform" (p22) at 288,504, 51x16px: 13px, font-weight 400, letter-spacing normal, line-height 18.9px (1.45)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

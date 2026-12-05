Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 text "{reason} · {reason}"
- e199 text "CPU {cpu}% / {cpu target}% · RAM {ram}% / {ram target}% target"
- e204 text "{pressure message}"

Look, read from the approved design by script and judged by the shared tester:
- text "{pressure message}" (e204): background var(--hx-color-primary-soft)
- one box (e197) around the 3 rows from text "{reason} · {reason}" (e198) to text "{pressure message}" (e204)
- icon beside "{pressure message}" (e201): <svg viewBox="0 0 16 16"><path d="M8 1.5 15 14H1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6v4M8 11.5v1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>; 16x16px; colour var(--hx-color-primary-ink) = #6b4a00
- 14px text: "{reason} · {reason}", "CPU {cpu}% / {cpu target}% · ...", "{pressure message}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e197): 586x133px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 14px 16px 14px 16px
- text "{pressure message}" (e204): 552x42px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 8px, padding 10px 12px 10px 12px, text rgb(107,74,0) 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
- text "{reason} · {reason}" (e198): text rgb(161,24,31) 14px, font-weight 600, letter-spacing normal, line-height 20.3px (1.45)
- text "CPU {cpu}% / {cpu target}% · RAM {ram}% / {ra..." (e199): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height 20.3px (1.45)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- icon: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)

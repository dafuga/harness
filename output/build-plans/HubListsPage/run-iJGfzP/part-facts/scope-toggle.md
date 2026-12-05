Contract rows, fixed by the build before you started (design element, kind, example value):
- e51 text "Work"
- e51 link "Work"
- e54 text "Personal"
- e54 link "Personal"
- e57 text "Both"
- e57 link "Both"

Look, read from the approved design by script and judged by the shared tester:
- one box (e50) around the 3 rows from text "Work" (e51) to link "Both" (e57)
- icon beside "Work Work" (e52): <svg viewBox="0 0 24 24"><path d="M4 8h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/></svg>; 14x14px; colour var(--hx-color-text-supporting) = #3b4650
- icon beside "Personal Personal" (e55): <svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0"/></svg>; 14x14px; colour var(--hx-color-text-supporting) = #3b4650
- 13px text: "Work", "Personal", "Both"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e50): 253x44px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 12px, padding 3px 3px 3px 3px
- text "Both" (e57): 58x36px, background rgb(236,237,238), radius 9px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height 18.2px (1.4)
- text "Work" (e51): text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height 18.2px (1.4)
- text "Personal" (e54): text rgb(59,70,80) 13px, font-weight 600, letter-spacing normal, line-height 18.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-selected) = #ecedee
- text: var(--hx-color-text) = #0d1a26
- icon: var(--hx-color-text-supporting) = #3b4650

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Both" (p7) at 298,90, 29x15px: 13px, font-weight 600, letter-spacing normal, line-height 18.2px (1.4)
- button "Both" (p7) at 255,76, 115x44px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

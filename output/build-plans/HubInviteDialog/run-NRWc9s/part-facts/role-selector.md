Contract rows, fixed by the build before you started (design element, kind, example value):
- e79 text "Role"
- e81 text "Comment · read and leave comments"
- e85 text "Write · read, comment and ask AI"
- e86 text "Comment · read and leave comments"
- e89 text "Read · browse only"

Look, read from the approved design by script and judged by the shared tester:
- one box (e84) around the 3 rows from text "Write · read, comment and ask AI" (e85) to text "Read · browse only" (e89): 470x134px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 4px 4px 4px 4px
- icon beside "Comment · read and leave comments" (e82): <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Comment · read and leave comments Comment · r..." (e87): <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>; 16x16px; colour var(--hx-gold) = #755200
- 15px text: "Comment · read and leave comm..."
- 14px text: "Write · read, comment and ask AI", "Comment · read and leave comm...", "Read · browse only"
- 13px text: "Role"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Comment · read and leave comments" (e86): 460x40px, background rgb(228,232,237), radius 6px, padding 0px 10px 0px 10px, text rgb(26,35,48) 14px, font-weight 600, letter-spacing normal, line-height normal
- text "Comment · read and leave comments" (e81): 470x44px, background rgb(250,252,254), border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(26,35,48) 15px, font-weight 400, letter-spacing normal, line-height normal
- text "Role" (e79): text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Write · read, comment and ask AI" (e85): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Read · browse only" (e89): text rgb(26,35,48) 14px, font-weight 400, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)
- icon: var(--hx-gold) = #755200
- border: var(--hx-color-surface-card-line) = #cfd6e0

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Role" (p3) at 20,175, 28x16px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Comment · read and leave comments" (p4) at 35,215, 270x18px: 16px, font-weight 400, letter-spacing normal, line-height 22px (1.38)
- text "Write · read, comment and ask AI" (p5) at 63,278, 226x18px: 15px, font-weight 400, letter-spacing normal, line-height 20px (1.33)
- text "Read · browse only" (p7) at 63,378, 129x18px: 15px, font-weight 400, letter-spacing normal, line-height 20px (1.33)
- combobox "Role" (p12) at 20,198, 350x52px
- listbox "Role" (p13) at 20,258, 350x158px
- option "Write · read, comment and ask AI" (p5) at 25,263, 340x48px
- option "Comment · read and leave comments" (p6) at 25,313, 340x48px
- option "Read · browse only" (p7) at 25,363, 340x48px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e80 link "Open Groceries"
- e82 text "Groceries"
- e83 text "Sat 5 Dec"
- e89 text "5 of 12 done"
- e91 text "Personal"
- e94 text "On Home"
- e98 text "2 new from Family"

Look, read from the approved design by script and judged by the shared tester:
- text "Personal" (e91): background var(--hx-color-info-soft)
- e88, about 264x6px: painted green (hue 163)
- e97, about 9x8px: painted blue (hue 211)
- one box (e79) around the 7 rows from link "Open Groceries" (e80) to text "2 new from Family" (e98)
- icon beside "Groceries Sat 5 Dec" (e84): <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>; 18x18px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Personal Personal" (e92): <svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0"/></svg>; 12x12px; colour var(--hx-color-info-ink) = #1b5a99
- icon beside "On Home On Home" (e95): <svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>; 12x12px; colour var(--hx-color-text-muted) = #56606a
- 15px text: "Groceries"
- 12px text: "5 of 12 done", "2 new from Family"
- 11px text: "Sat 5 Dec", "Personal", "On Home"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e79): 377x114px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px, padding 16px 16px 16px 16px
- text "Sat 5 Dec" (e83): 66x19px, background rgb(228,232,237), radius pill, padding 2px 8px 2px 8px, text rgb(59,70,80) 11px, font-weight 650, letter-spacing normal, line-height 15.4px (1.4)
- text "Personal" (e91): 74x18px, background rgb(232,243,255), radius 6px, padding 1px 7px 1px 5px, text rgb(27,90,153) 11px, font-weight 650, letter-spacing normal, line-height 16px (1.45)
- text "5 of 12 done" (e89): text rgb(59,70,80) 12px, font-weight 650, letter-spacing normal, line-height 16px (1.33)
- text "On Home" (e94): text rgb(86,96,106) 11px, font-weight 650, letter-spacing normal, line-height 15.4px (1.4)
- text "2 new from Family" (e98): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Groceries" (e82): text rgb(13,26,38) 15px, font-weight 650, letter-spacing normal, line-height 22px (1.47)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-info-soft) = #e8f3ff
- text: var(--hx-color-info-ink) = #1b5a99 (board #4875a4)
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-success) = #0c6645 (board #228065)
- background: var(--hx-color-badge-slate) = #5d6f8c (board #4875a4)
- icon: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-info-ink) = #1b5a99 (board #4875a4)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Sat 5 Dec" (e83)
- text "5 of 12 done" (e89)
- text "On Home" (e94)
- text "2 new from Family" (e98)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

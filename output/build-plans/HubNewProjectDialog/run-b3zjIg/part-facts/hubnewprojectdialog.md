Contract rows, fixed by the build before you started (design element, kind, example value):
- e113 text "Repository"
- e115 text "Choose a repository"
- e119 text "Project name"
- e121 text "Create project"
- e121 button "Create project"
- e123 text "Connected as ada-example. The server checks again that you administer the repository."
- e107 text "New project"
- e108 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- one box (e105) around the 7 rows from text "New project" (e107) to text "Connected as ada-example. The server checks a..." (e123)
- icon beside "Choose a repository" (e116): <svg viewBox="0 0 12 12"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>; 12x12px; colour var(--hx-color-text-muted) = #56606a
- icon beside "New project" (e109): <svg viewBox="0 0 14 14"><path d="M3 3l8 8M11 3l-8 8"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- 18px text: "New project"
- 15px text: "Create project"
- 14px text: "Choose a repository"
- 13px text: "Repository", "Project name", "Connected as ada-example. The..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Connected as ada-example. The server checks a..." (e123): 518x72px, border-top 1px solid rgb(201,196,172), square corners, padding 16px 24px 16px 24px, text rgb(86,96,106) 13px, font-weight 400, letter-spacing normal, line-height 19.5px (1.5)
- text "Choose a repository" (e115): 470x42px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px, text rgb(86,96,106) 14px, font-weight 400, letter-spacing normal, line-height normal
- text "Create project" (e121): 470x44px, background rgb(227,230,235), radius 8px, padding 1px 6px 1px 6px, text rgb(86,96,106) 15px, font-weight 650, letter-spacing normal, line-height normal
- text "New project" (e107): text rgb(26,35,48) 18px, font-weight 650, letter-spacing normal, line-height normal
- text "Repository" (e113): text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Project name" (e119): text rgb(26,35,48) 13px, font-weight 600, letter-spacing normal, line-height normal
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "New project" (p1) at 20,31, 113x23px: 20px, font-weight 700, letter-spacing normal, line-height 28px (1.4)
- text "Repository" (p2) at 20,90, 69x16px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Project name" (p3) at 20,186, 83x16px: 13px, font-weight 600, letter-spacing normal, line-height 18px (1.38)
- text "Create project" (p4) at 141,304, 108x18px: 16px, font-weight 600, letter-spacing normal, line-height normal
- text "Connected as ada-example. The server checks a..." (p5) at 20,532, 348x36px: 13px, font-weight 400, letter-spacing normal, line-height 20px (1.54)
- dialog "New project" (p1) at 0,0, 390x600px
- button "Close" (p7) at 334,21, 44x44px
- combobox "Repository" (p8) at 35,116, 292x50px
- textbox "Project name" (p9) at 35,212, 320x50px
- button "Create project" (p4) at 20,287, 350x52px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Choose a repository" (e115)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Repository picker: p2, p8
- Project name field: p3, p9
- Create project button: p4
- Connected account note: p5
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e215 text "The agent's question for the person"
- e216 textbox "Reply to the Chief of Staff"
- e192 text "Browser viewer"

Look, read from the approved design by script and judged by the shared tester:
- text "The agent's question for the person" (e215): background var(--hx-color-primary-soft)
- one box (e214) around the 2 rows from text "The agent's question for the person" (e215) to textbox "Reply to the Chief of Staff" (e216)
- icon beside "The agent's question for the person" (e199): <svg width="52" height="12" viewBox="0 0 52 12"><circle cx="6" cy="6" r="5" fill="var(--border2)"/><circle cx="26" cy="6" r="5" fill="var(--border2)"/><circle cx="46" cy="6" r="5" fill="var(--border2)"/></svg>
- icon beside "The agent's question for the person" (e204): <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6" cy="6" r="4.5"/><path d="M1.5 6h9M6 1.5c2 2.5 2 6.500 0 9M6 1.500c-2 2.500-2 6.500 0 9"/></svg>
- icon beside "Browser viewer" (e194): <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>
- 18px text: "Browser viewer"
- 15px text: "The agent's question for the ..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "The agent's question for the person" (e215): 471x165px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 10px, padding 16px 16px 16px 16px, text rgb(26,35,48) 15px bold
- textbox "Reply to the Chief of Staff" (e216): 437x96px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 10px 12px 10px 12px
- text "Browser viewer" (e192): text rgb(26,35,48) 18px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Browser viewer" (p1) at 16,42, 145x23px
- text "Embedded browser view of the ask's web address" (p2) at 53,102, 303x16px
- text "The agent's question for the person" (p3) at 31,361, 226x16px
- text "Reply to the Chief of Staff" (p5) at 29,475, 177x18px
- button "Close" (p6) at 330,32, 44x44px
- button "Send" (p7) at 324,540, 50x44px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Agent question: p3
- Reply composer: p5
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e57 text "View"
- e59 text "The courtyard"
- e63 text "New view"
- e63 button "New view"
- e66 button "View settings"

Look, read from the approved design by script and judged by the shared tester:
- text "New view" (e63): background var(--hx-color-primary-fill)
- button "New view" (e63): background var(--hx-color-primary-fill), filled yellow (hue 44)
- one box (e55) around the 4 rows from text "View" (e57) to button "View settings" (e66)
- icon beside "The courtyard" (e60): <svg viewBox="0 0 16 16"><path d="M4 6.5 8 10.5 12 6.5"/></svg>
- icon beside "New view New view" (e64): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>
- icon (e67): <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.9M8 12.3v1.9M1.8 8h1.9M12.3 8h1.9M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M3.5 12.5l1.3-1.3M11.2 4.8l1.3-1.3"/></svg>
- 14px text: "The courtyard"
- 13px text: "New view"
- 12px text: "View"
- button "View settings" (e66): its box is drawn 38x38px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e55): 1156x91px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px, padding 14px 16px 14px 16px
- button "View settings" (e66): 38x38px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px
- text "New view" (e63): 112x38px, background rgb(243,195,59), border 1px solid rgb(226,194,98), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px bold
- text "The courtyard" (e59): 360x38px, background rgb(242,239,227), border 1px solid rgb(182,200,219), radius 8px, padding 0px 12px 0px 12px, text rgb(13,26,38) 14px regular
- text "View" (e57): text rgb(51,65,79) 12px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-fill) = #f3c33b
- border #e2c262: no theme token has this value

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1120: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "View" (p3) at 33,127, 31x16px
- text "The courtyard" (p4) at 46,163, 96x18px
- text "New view" (p8) at 148,289, 68x18px
- combobox "View" (p28) at 33,151, 324x44px
- button "New view" (p8) at 33,277, 272x44px
- button "View settings" (p33) at 313,277, 44x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

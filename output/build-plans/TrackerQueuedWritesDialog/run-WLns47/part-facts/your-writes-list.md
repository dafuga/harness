Contract rows, fixed by the build before you started (design element, kind, example value):
- e48 text "Your writes"
- e51 text "Move 'Renew car insurance' to Done"
- e53 text "Pending"
- e55 text "Review and discard"
- e55 button "Review and discard"
- e57 text "Add note to 'Office move checklist'"
- e59 text "Acknowledged"
- e62 text "Set due date for 'Quarterly budget review' to 14 Dec"
- e64 text "Conflict"
- e66 text "Review and discard"
- e66 button "Review and discard"
- e68 text "Rename 'Garden plan' to 'Garden plan 2027'"
- e70 text "Rejected"

Look, read from the approved design by script and judged by the shared tester:
- text "Pending" (e53): background var(--ask)
- text "Acknowledged" (e59): background var(--green)
- text "Conflict" (e64): background var(--pink)
- one box (e47) around the 11 rows from text "Your writes" (e48) to text "Rejected" (e70)
- 18px text: "Your writes"
- 14.5px text: "Move 'Renew car insurance' to...", "Add note to 'Office move chec...", "Set due date for 'Quarterly b...", "Rename 'Garden plan' to 'Gard..."
- 13px text: "Review and discard"
- 12px text: "Pending", "Acknowledged", "Conflict", "Rejected"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e47): 716x315px, background rgb(242,238,223), border 1px solid rgb(217,213,196), radius 14px, padding 22px 24px 22px 24px
- text "Conflict" (e64): 69x23px, background rgb(246,217,220), radius pill, padding 3px 10px 3px 10px, text rgb(163,34,46) 12px bold
- text "Pending" (e53): 70x23px, background rgb(241,233,207), border 1px solid rgb(214,196,138), radius pill, padding 3px 10px 3px 10px, text rgb(138,106,16) 12px bold
- text "Rejected" (e70): 74x23px, background rgb(227,230,234), radius pill, padding 3px 10px 3px 10px, text rgb(68,77,88) 12px bold
- text "Acknowledged" (e59): 109x23px, background rgb(205,238,224), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px bold
- text "Review and discard" (e55): 146x32px, border 1px solid rgb(207,214,224), radius 8px, padding 7px 12px 7px 12px, text rgb(26,35,48) 13px regular
- text "Review and discard" (e66): 146x32px, border 1px solid rgb(207,214,224), radius 8px, padding 7px 12px 7px 12px, text rgb(26,35,48) 13px regular
- text "Add note to 'Office move checklist'" (e57): text rgb(26,35,48) 14.5px regular
- text "Move 'Renew car insurance' to Done" (e51): text rgb(26,35,48) 14.5px regular
- text "Rename 'Garden plan' to 'Garden plan 2027'" (e68): text rgb(26,35,48) 14.5px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x960: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Your writes" (p1) at 33,68, 115x26px
- text "Move 'Renew car insurance' to Done" (p3) at 48,157, 250x18px
- text "Add note to 'Office move checklist'" (p6) at 48,302, 240x18px
- text "Set due date for 'Quarterly budget review' to..." (p8) at 48,395, 288x39px
- text "Rename 'Garden plan' to 'Garden plan 2027'" (p11) at 48,561, 260x39px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

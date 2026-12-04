Contract rows, fixed by the build before you started (design element, kind, example value):
- e58 text "Work"
- e62 text "Personal"
- e66 text "Both"

Look, read from the approved design by script and judged by the shared tester:
- one box (e57) around the 3 rows from text "Work" (e58) to text "Both" (e66)
- icon beside "Work Work" (e59): <svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2"/></svg>
- icon beside "Personal Personal" (e63): <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>
- 13px text: "Work", "Personal", "Both"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e57): 260x44px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 10px, padding 4px 4px 4px 4px
- text "Work" (e58): 84x34px, background rgb(255,255,255), radius 7px, text rgb(13,26,38) 13px regular
- text "Both" (e66): text rgb(59,70,80) 13px regular
- text "Personal" (e62): text rgb(59,70,80) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border) = #d2d6dc
- background: var(--hx-color-control) = #ffffff
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Work" (p5) at 70,91, 40x16px
- text "Personal" (p6) at 173,91, 68x16px
- text "Both" (p7) at 294,91, 36x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

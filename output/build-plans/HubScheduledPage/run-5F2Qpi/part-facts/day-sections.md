Contract rows, fixed by the build before you started (design element, kind, example value):
- e113 text "TODAY"
- e116 text "23:00"
- e118 text "Nightly tracker backup"
- e119 text "Tracker keeper · the box"
- e126 text "Daily"
- e128 text "TOMORROW"
- e131 text "07:30"
- e133 text "Morning brief for Daniel"
- e134 text "Chief of Staff · primary Mac"
- e141 text "Every day"
- e143 text "09:00"
- e145 text "Nudge production call test"
- e146 text "Grok Bot · the box"
- e148 text "One-off"
- e150 text "MON 23 NOV"
- e153 text "10:00"
- e155 text "Dependency update sweep"
- e156 text "Harness builder · MB2"
- e163 text "Weekly"
- e165 text "12:00"
- e167 text "Weekly cost report"
- e168 text "Chief of Staff · primary Mac"
- e175 text "Weekly"
- e177 text "TUE 1 DEC"
- e180 text "09:00"
- e182 text "Rotate service tokens reminder"
- e183 text "Chief of Staff · primary Mac"
- e188 text "Paused"

Look, read from the approved design by script and judged by the shared tester:
- text "Paused" (e188): background var(--hx-color-chip-rec)
- one box (e114) around the 4 rows from text "23:00" (e116) to text "Daily" (e126): 830x71px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- one box (e129) around the 8 rows from text "07:30" (e131) to text "One-off" (e148): 830x141px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- one box (e151) around the 8 rows from text "10:00" (e153) to text "Weekly" (e175): 830x141px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- one box (e178) around the 4 rows from text "09:00" (e180) to text "Paused" (e188): 830x71px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px
- a band (e130) behind the 4 rows from text "07:30" (e131) to text "Every day" (e141): 828x70px, border-bottom 1px solid rgb(207,214,224), square corners, padding 14px 16px 14px 16px, no background of its own (rgb(242,245,250) behind it)
- a band (e152) behind the 4 rows from text "10:00" (e153) to text "Weekly" (e163): 828x70px, border-bottom 1px solid rgb(207,214,224), square corners, padding 14px 16px 14px 16px, no background of its own (rgb(242,245,250) behind it)
- icon beside "Daily" (e121) and 3 more like it: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5V6a2 2 0 0 1 2-2h8.5"/><path d="M11 2.5 13 4l-2 1.5"/><path d="M13.5 8.5V10a2 2 0 0 1-2 2H3"/><path d="M5 11.5 3 10l2-1.5"/></svg>; 12x12px; colour var(--hx-color-chip-grey-text) = #33414f
- icon beside "Paused" (e185): <svg viewBox="0 0 16 16" fill="currentColor"><rect x="4" y="3" width="2.6" height="10" rx="0.8"/><rect x="9.4" y="3" width="2.6" height="10" rx="0.8"/></svg>; 12x12px; colour var(--hx-color-warning-ink) = #6e4c12
- 15px text: "Nightly tracker backup", "Morning brief for Daniel", "Nudge production call test", "Dependency update sweep", "Weekly cost report", "Rotate service tokens reminder"
- 14px text: "23:00", "07:30", "09:00", "10:00", "12:00"
- 13px text: "Tracker keeper · the box", "Chief of Staff · primary Mac", "Grok Bot · the box", "Harness builder · MB2"
- 12px text: "TODAY", "Daily", "TOMORROW", "Every day", "One-off", "MON 23 NOV" and 4 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "One-off" (e148): 72x24px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 10px 0px 10px, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Daily" (e126): 74x24px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 10px 0px 10px, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Paused" (e188): 89x24px, background rgb(236,223,180), radius pill, padding 0px 10px 0px 10px, text rgb(110,76,18) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Weekly" (e163): 89x24px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 10px 0px 10px, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Weekly" (e175): 89x24px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 10px 0px 10px, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Every day" (e141): 106x24px, background rgb(228,232,237), border 1px solid rgb(182,200,219), radius pill, padding 0px 10px 0px 10px, text rgb(51,65,79) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "12:00" (e165): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "09:00" (e180): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "23:00" (e116): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- text "07:30" (e131): text rgb(51,65,79) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- and 18 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface-raised) = #e4e8ed (board #e0e6ef)
- border: var(--hx-color-info-line) = #b6c8db (board #b7c1cf)
- background: var(--hx-color-chip-rec) = #ecdfb4 (board #f3e4c0)
- text: var(--hx-color-warning-ink) = #6e4c12
- icon: var(--hx-color-chip-grey-text) = #33414f
- icon: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "TODAY" (p12) at 20,259, 50x14px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "TOMORROW" (p17) at 20,395, 90x14px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "MON 23 NOV" (p26) at 20,624, 96x14px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
- text "TUE 1 DEC" (p35) at 20,853, 78x14px: 12px, font-weight 700, letter-spacing 0.08em (0.96px), line-height 16px (1.33)
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

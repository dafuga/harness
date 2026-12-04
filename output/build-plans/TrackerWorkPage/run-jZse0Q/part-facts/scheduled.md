Contract rows, fixed by the build before you started (design element, kind, example value):
- e132 text "Scheduled"
- e135 text "Today"
- e136 button "Morning brief weekdays"
- e139 text "07:30"
- e140 text "Morning brief weekdays"
- e142 text "daniel-primary-mbp"
- e146 text "Repeats"
- e153 text "Tomorrow"
- e154 button "Nightly release check"
- e157 text "02:00"
- e158 text "Nightly release check"
- e160 text "dcnuc3"
- e164 text "Repeats"
- e171 text "Mon 7 Dec"
- e172 button "Weekly backup verify"
- e175 text "08:00"
- e176 text "Weekly backup verify"
- e178 text "dcnuc3"
- e182 text "Repeats"

Look, read from the approved design by script and judged by the shared tester:
- text "Repeats" (e146): background var(--hx-color-info-soft)
- text "Repeats" (e164): background var(--hx-color-info-soft)
- text "Repeats" (e182): background var(--hx-color-info-soft)
- one box (e130) around the 19 rows from text "Scheduled" (e132) to text "Repeats" (e182)
- one box (e136) around the 5 rows from button "Morning brief weekdays" (e136) to text "Repeats" (e146)
- one box (e154) around the 5 rows from button "Nightly release check" (e154) to text "Repeats" (e164)
- one box (e172) around the 5 rows from button "Weekly backup verify" (e172) to text "Repeats" (e182)
- icon beside "daniel-primary-mbp daniel-primary-mbp" (e143) and 2 more like it: <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1.3"/><path d="M6 13.5h4M8 11v2.5"/></svg>
- icon beside "Repeats Repeats" (e147) and 2 more like it: <svg viewBox="0 0 16 16"><path d="M3 7V6.2A2.2 2.2 0 0 1 5.2 4H13M13 9v.8a2.2 2.2 0 0 1-2.2 2.2H3"/><path d="M11 2.5 13 4l-2 1.5M5 14.5 3 13l2-1.5"/></svg>
- icon beside "07:30 Morning brief weekdays daniel-primary-m..." (e150) and 2 more like it: <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
- 16px text: "Scheduled"
- 14px text: "Morning brief weekdays", "Nightly release check", "Weekly backup verify"
- 13px text: "Today", "07:30", "Tomorrow", "02:00", "Mon 7 Dec", "08:00"
- 12px text: "daniel-primary-mbp", "Repeats", "dcnuc3"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e130): 1144x172px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 14px, padding 18px 20px 20px 20px
- text "Repeats" (e146): 84x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Repeats" (e164): 84x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Repeats" (e182): 84x22px, background rgb(232,243,255), border 1px solid rgb(182,200,219), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- button "Morning brief weekdays" (e136): 357x72px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 12px, padding 12px 14px 12px 14px
- button "Weekly backup verify" (e172): 357x72px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 12px, padding 12px 14px 12px 14px
- button "Nightly release check" (e154): 357x72px, background rgb(242,239,227), border 1px solid rgb(210,214,220), radius 12px, padding 12px 14px 12px 14px
- text "07:30" (e139): text rgb(59,70,80) 13px bold
- text "02:00" (e157): text rgb(59,70,80) 13px bold
- text "08:00" (e175): text rgb(59,70,80) 13px bold
- and 10 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border) = #d2d6dc
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-background) = #f2efe3
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-info-soft) = #e8f3ff
- border: var(--hx-color-info-line) = #b6c8db
- text: var(--hx-color-info-ink) = #1b5a99

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x2000: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Scheduled" (p34) at 16,982, 89x20px
- text "Today" (p35) at 16,1016, 39x16px
- text "07:30" (p36) at 31,1055, 43x19px
- text "Morning brief weekdays" (p37) at 93,1054, 175x19px
- text "daniel-primary-mbp" (p38) at 119,1083, 115x15px
- text "Repeats" (p39) at 120,1113, 47x15px
- text "Tomorrow" (p40) at 16,1162, 65x16px
- text "02:00" (p41) at 31,1201, 43x19px
- text "Nightly release check" (p42) at 93,1200, 157x19px
- text "Mon 7 Dec" (p45) at 16,1277, 67x16px
- text "08:00" (p46) at 31,1317, 43x19px
- text "Weekly backup verify" (p47) at 93,1316, 157x19px
- button "Morning brief weekdays" (p37) at 16,1041, 358x106px
- button "Nightly release check" (p42) at 16,1187, 358x75px
- button "Weekly backup verify" (p47) at 16,1303, 358x75px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

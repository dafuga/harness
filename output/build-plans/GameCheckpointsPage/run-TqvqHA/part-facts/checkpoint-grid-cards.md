Contract rows, fixed by the build before you started (design element, kind, example value):
- e66 text "Title screen"
- e67 text "saved 09:12"
- e75 text "Tutorial: jump"
- e76 text "saved 09:48"
- e84 text "Level 1 start"
- e85 text "saved 10:20"
- e93 text "Collect the key"
- e94 text "saved 11:05"
- e103 text "Mid-level save"
- e104 text "saved 12:31"
- e112 text "Boss intro"
- e113 text "saved 13:57"
- e122 text "Level 1 complete"
- e123 text "saved 14:20"

Look, read from the approved design by script and judged by the shared tester:
- one box (e60) around the 2 rows from text "Title screen" (e66) to text "saved 09:12" (e67)
- one box (e69) around the 2 rows from text "Tutorial: jump" (e75) to text "saved 09:48" (e76)
- one box (e78) around the 2 rows from text "Level 1 start" (e84) to text "saved 10:20" (e85)
- one box (e87) around the 2 rows from text "Collect the key" (e93) to text "saved 11:05" (e94)
- one box (e96) around the 2 rows from text "Mid-level save" (e103) to text "saved 12:31" (e104)
- one box (e106) around the 2 rows from text "Boss intro" (e112) to text "saved 13:57" (e113)
- one box (e115) around the 2 rows from text "Level 1 complete" (e122) to text "saved 14:20" (e123)
- icon beside "Title screen saved 09:12" (e61): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="18" y="30" width="28" height="5" rx="1"/><rect x="58" y="30" width="8" height="12" rx="1"/></svg>
- icon beside "Tutorial: jump saved 09:48" (e70): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="50" y="22" width="24" height="5" rx="1"/><rect x="34" y="30" width="8" height="12" rx="1"/></svg>
- icon beside "Level 1 start saved 10:20" (e79): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="70" y="28" width="30" height="4" rx="1"/><rect x="22" y="30" width="8" height="12" rx="1"/></svg>
- icon beside "Collect the key saved 11:05" (e88): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="80" y="26" width="8" height="8" rx="4"/><rect x="50" y="30" width="8" height="12" rx="1"/></svg>
- icon beside "Mid-level save saved 12:31" (e97): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="12" y="28" width="20" height="4" rx="1"/><rect x="46" y="36" width="20" height="4" rx="1"/><rect x="72" y="30" width="8" height="12" rx="1"/></svg>
- icon beside "Boss intro saved 13:57" (e107): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="66" y="20" width="28" height="22" rx="4"/><rect x="24" y="30" width="8" height="12" rx="1"/></svg>
- icon beside "Level 1 complete saved 14:20" (e116): <svg viewBox="0 0 110 56"><rect width="110" height="56"/><rect x="0" y="42" width="110" height="14"/><rect x="14" y="30" width="24" height="4" rx="1"/><rect x="78" y="20" width="12" height="22" rx="2"/><rect x="44" y="30" width="8" height="12" rx="1"/></svg>
- 12.5px text: "Title screen", "Tutorial: jump", "Level 1 start", "Collect the key", "Mid-level save", "Boss intro" and 1 more
- 11px text: "saved 09:12", "saved 09:48", "saved 10:20", "saved 11:05", "saved 12:31", "saved 13:57" and 1 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "saved 09:12" (e67): text rgb(90,102,116) 11px regular
- text "saved 09:48" (e76): text rgb(90,102,116) 11px regular
- text "saved 10:20" (e85): text rgb(90,102,116) 11px regular
- text "saved 11:05" (e94): text rgb(90,102,116) 11px regular
- text "saved 12:31" (e104): text rgb(90,102,116) 11px regular
- text "saved 13:57" (e113): text rgb(90,102,116) 11px regular
- text "saved 14:20" (e123): text rgb(90,102,116) 11px regular
- text "Title screen" (e66): text rgb(13,26,38) 12.5px bold
- text "Tutorial: jump" (e75): text rgb(13,26,38) 12.5px bold
- text "Level 1 start" (e84): text rgb(13,26,38) 12.5px bold
- and 4 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1100: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Title screen" (p7) at 121,216, 84x18px
- text "saved 09:12" (p8) at 121,237, 68x15px
- text "Tutorial: jump" (p9) at 121,296, 98x18px
- text "saved 09:48" (p10) at 121,317, 71x15px
- text "Level 1 start" (p11) at 121,376, 86x18px
- text "saved 10:20" (p12) at 121,397, 68x15px
- text "Collect the key" (p13) at 121,456, 106x18px
- text "saved 11:05" (p14) at 121,477, 66x15px
- text "Mid-level save" (p15) at 121,536, 103x18px
- text "saved 12:31" (p16) at 121,557, 66x15px
- text "Boss intro" (p17) at 121,616, 72x18px
- text "saved 13:57" (p18) at 121,637, 68x15px
- text "Level 1 complete" (p19) at 121,696, 119x18px
- text "saved 14:20" (p20) at 121,717, 68x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

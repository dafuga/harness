Contract rows, fixed by the build before you started (design element, kind, example value):
- e211 text "TODAY"
- e214 button "Nightly tracker backup"
- e215 text "23:00"
- e217 text "Nightly tracker backup"
- e218 text "Tracker keeper · the box"
- e219 text "Daily"
- e223 text "TOMORROW"
- e226 button "Morning brief for Daniel"
- e227 text "07:30"
- e229 text "Morning brief for Daniel"
- e230 text "Chief of Staff · primary Mac"
- e231 text "Every day"
- e235 button "Nudge production call test"
- e236 text "09:00"
- e238 text "Nudge production call test"
- e239 text "Grok Bot · the box"
- e240 text "One-off"
- e242 text "MON 23 NOV"
- e245 button "Dependency update sweep"
- e246 text "10:00"
- e248 text "Dependency update sweep"
- e249 text "Harness builder · MB2"
- e250 text "Weekly"
- e254 button "Weekly cost report"
- e255 text "12:00"
- e257 text "Weekly cost report"
- e258 text "Chief of Staff · primary Mac"
- e259 text "Weekly"
- e263 text "TUE 1 DEC"
- e266 button "Rotate service tokens reminder"
- e267 text "09:00"
- e269 text "Rotate service tokens reminder"
- e270 text "Chief of Staff · primary Mac"
- e271 text "Paused"

Look, read from the approved design by script and judged by the shared tester:
- one box (e214) around the 5 rows from button "Nightly tracker backup" (e214) to text "Daily" (e219)
- one box (e226) around the 5 rows from button "Morning brief for Daniel" (e226) to text "Every day" (e231)
- one box (e235) around the 5 rows from button "Nudge production call test" (e235) to text "One-off" (e240)
- one box (e245) around the 5 rows from button "Dependency update sweep" (e245) to text "Weekly" (e250)
- one box (e254) around the 5 rows from button "Weekly cost report" (e254) to text "Weekly" (e259)
- one box (e266) around the 5 rows from button "Rotate service tokens reminder" (e266) to text "Paused" (e271)
- icon beside "Daily Daily" (e220) and 3 more like it: <svg viewBox="0 0 16 16"><path d="M2.5 8a5.5 5.5 0 0 1 9.6-3.7M13.5 8a5.5 5.5 0 0 1-9.6 3.7M12.5 1.8v2.7H9.8M3.5 14.2v-2.7h2.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
- icon beside "Paused Paused" (e272): <svg viewBox="0 0 16 16"><rect x="4" y="3" width="2.6" height="10" rx="0.6" fill="currentColor"/><rect x="9.4" y="3" width="2.6" height="10" rx="0.6" fill="currentColor"/></svg>
- 14px text: "23:00", "Nightly tracker backup", "07:30", "Morning brief for Daniel", "09:00", "Nudge production call test" and 6 more
- 12px text: "Tracker keeper · the box", "Daily", "Chief of Staff · primary Mac", "Every day", "Grok Bot · the box", "One-off" and 6 more
- 11px text: "TODAY", "TOMORROW", "MON 23 NOV", "TUE 1 DEC"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Paused" (e271): 87x24px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius pill, padding 4px 9px 4px 9px, text rgb(51,65,79) 12px bold
- button "Nightly tracker backup" (e214): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- button "Morning brief for Daniel" (e226): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- button "Nudge production call test" (e235): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- button "Dependency update sweep" (e245): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- button "Weekly cost report" (e254): 471x59px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- button "Rotate service tokens reminder" (e266): 471x59px, background rgb(227,230,235), border 1px solid rgb(207,214,224), radius 10px, padding 12px 14px 12px 14px
- text "One-off" (e240): text rgb(86,96,106) 12px regular
- text "Daily" (e219): text rgb(86,96,106) 12px regular
- text "23:00" (e215): text rgb(13,26,38) 14px bold
- and 24 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-grey) = #e3e6eb
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x800: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "TODAY" (p12) at 18,163, 50x14px
- text "23:00" (p13) at 29,200, 48x18px
- text "Daily" (p14) at 45,226, 30x14px
- text "Nightly tracker backup" (p15) at 117,200, 194x18px
- text "Tracker keeper · the box" (p16) at 117,222, 157x15px
- text "TOMORROW" (p17) at 18,267, 90x14px
- text "07:30" (p18) at 29,304, 48x18px
- text "Every day" (p19) at 45,330, 60x14px
- text "Morning brief for Daniel" (p20) at 117,304, 203x18px
- text "Chief of Staff · primary Mac" (p21) at 117,326, 178x15px
- text "09:00" (p22) at 29,380, 48x18px
- text "Nudge production call test" (p24) at 117,380, 225x18px
- text "Grok Bot · the box" (p25) at 117,402, 118x15px
- text "MON 23 NOV" (p26) at 18,447, 96x14px
- text "10:00" (p27) at 29,484, 48x18px
- text "Weekly" (p28) at 45,510, 43x14px
- text "Dependency update sweep" (p29) at 117,484, 228x18px
- text "Harness builder · MB2" (p30) at 117,506, 143x15px
- text "12:00" (p31) at 29,560, 48x18px
- text "Weekly cost report" (p33) at 117,560, 160x18px
- text "TUE 1 DEC" (p35) at 18,627, 78x14px
- text "Rotate service tokens reminder" (p38) at 118,664, 184x38px
- button "Nightly tracker backup" (p15) at 16,186, 358x68px
- button "Morning brief for Daniel" (p20) at 16,290, 358x68px
- button "Nudge production call test" (p24) at 16,366, 358x68px
- button "Dependency update sweep" (p29) at 16,470, 358x68px
- button "Weekly cost report" (p33) at 16,546, 358x68px
- button "Rotate service tokens reminder" (p38) at 16,650, 358x86px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e54 button "Back"
- e57 button "Forward"
- e60 button "Reload"
- e68 text "https://auth.openai.com/log-in"
- e68 link "https://auth.openai.com/log-in"
- e69 button "Type"
- e73 text "Take over"
- e73 button "Take over"
- e74 text "End session"
- e74 button "End session"

Look, read from the approved design by script and judged by the shared tester:
- text "Take over" (e73): background var(--hx-color-primary)
- button "Take over" (e73): background var(--hx-color-primary), filled yellow (hue 42)
- one box (e52) around the 7 rows from button "Back" (e54) to button "End session" (e74)
- icon (e55): <svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon (e58): <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon (e61): <svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon beside "https://auth.openai.com/log-in" (e65): <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- icon (e70): <svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- 14px text: "Take over", "End session"
- 13.5px text: "https://auth.openai.com/log-in"
- button "Back" (e54): its box is drawn 34x34px
- button "Forward" (e57): its box is drawn 34x34px
- button "Reload" (e60): its box is drawn 34x34px
- button "Type" (e69): its box is drawn 34x34px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e52): 1172x56px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px, padding 10px 12px 10px 12px
- button "Back" (e54): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- button "Forward" (e57): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- button "Reload" (e60): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- button "Type" (e69): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Take over" (e73): 96x34px, background rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 14px bold
- text "https://auth.openai.com/log-in" (e68): 767x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px, text rgb(27,90,153) 13.5px regular
- text "End session" (e74): text rgb(26,35,48) 14px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0
- background: var(--hx-color-surface-card) = #fafcfe
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- text: var(--hx-color-text-dialog) = #1a2330
- icon: var(--hx-color-text-dialog) = #1a2330
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x740: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "https://auth.openai.com/log-in" (p1) at 36,88, 195x17px
- text "Take over" (p2) at 79,141, 68x18px
- text "End session" (p3) at 246,141, 86x18px
- button "Back" (p8) at 23,23, 44x44px
- button "Forward" (p9) at 71,23, 44x44px
- button "Reload" (p10) at 119,23, 44x44px
- button "Type" (p11) at 323,23, 44x44px
- button "https://auth.openai.com/log-in" (p1) at 36,88, 195x18px
- button "Take over" (p2) at 23,127, 180x46px
- button "End session" (p3) at 211,127, 156x46px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

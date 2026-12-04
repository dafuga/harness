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
- e78 text "Email address"
- e79 text "Personal account"
- e80 text "Continue"
- e80 button "Continue"
- e81 text "Hidden on daniel-primary-mbp · agent driving · task Rotate OpenAI key"
- e6 text "Harness Hub"
- e11 text "Home"
- e17 text "Tasks"
- e18 text "3"
- e23 text "Reminders"
- e24 text "2"
- e29 text "Agents"
- e33 text "Projects"
- e38 text "Scheduled"
- e43 text "Plans"
- e50 text "Settings"

Look, read from the approved design by script and judged by the shared tester:
- text "Take over" (e73): background var(--hx-color-primary)
- button "Take over" (e73): background var(--hx-color-primary), filled yellow (hue 42)
- text "3" (e18): background var(--hx-color-error-fill)
- one box (e52) around the 7 rows from button "Back" (e54) to button "End session" (e74)
- one box (e75) around the 3 rows from text "Email address" (e78) to button "Continue" (e80)
- icon beside "https://auth.openai.com/log-in Take over End ..." (e55): <svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon beside "https://auth.openai.com/log-in Take over End ..." (e58): <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon beside "https://auth.openai.com/log-in Take over End ..." (e61): <svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon beside "https://auth.openai.com/log-in" (e65): <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>; 14x14px; colour var(--hx-color-text-muted) = #56606a
- icon beside "https://auth.openai.com/log-in Take over End ..." (e70): <svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- icon beside "Harness Hub" (e4): <svg viewBox="0 0 14 14"><rect width="14" height="14" rx="4"/></svg>; 14x14px; colour var(--hx-color-primary-fill) = #f3c33b
- icon beside "Home" (e9): <svg viewBox="0 0 16 16"><path d="M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Tasks 3" (e13): <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="3" height="10" rx=".6"/><rect x="6.5" y="3" width="3" height="6.5" rx=".6"/><rect x="10.5" y="3" width="3" height="8" rx=".6"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Reminders 2" (e20): <svg viewBox="0 0 16 16"><path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z"/><path d="M6.5 14h3"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Agents" (e26): <svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Projects" (e31): <svg viewBox="0 0 16 16"><path d="M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Scheduled" (e35): <svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 7h11M5.5 2v3M10.5 2v3"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Plans" (e40): <svg viewBox="0 0 16 16"><path d="M4 2.5h5.2L12.5 5.8v7.7H4z"/><path d="M6.5 8.5h3.5M6.5 11h3.5"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- icon beside "Settings" (e46): <svg viewBox="0 0 16 16"><path d="M2.5 5h11M2.5 11h11"/><circle cx="6" cy="5" r="1.6"/><circle cx="10.5" cy="11" r="1.6"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 15px text: "Personal account", "Continue", "Harness Hub"
- 14px text: "Take over", "End session", "Home", "Tasks", "Reminders", "Agents" and 4 more
- 13.5px text: "https://auth.openai.com/log-in"
- 13px text: "Email address"
- 12.5px text: "Hidden on daniel-primary-mbp ..."
- 11px text: "3", "2"
- button "Back" (e54): its box is drawn 34x34px
- button "Forward" (e57): its box is drawn 34x34px
- button "Reload" (e60): its box is drawn 34x34px
- button "Type" (e69): its box is drawn 34x34px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "3" (e18): 20x20px, background rgb(217,55,63), radius pill, padding 0px 6px 0px 6px, text rgb(255,255,255) 11px bold
- text "2" (e24): 20x20px, background rgb(243,195,59), radius pill, padding 0px 6px 0px 6px, text rgb(13,26,38) 11px bold
- button "Back" (e54): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- button "Forward" (e57): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- button "Reload" (e60): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- button "Type" (e69): 34x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Take over" (e73): 96x34px, background rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 14px bold
- text "Personal account" (e79): 360x44px, background rgb(250,252,254), border 1px solid rgb(178,184,191), radius 8px, padding 0px 14px 0px 14px, text rgb(26,35,48) 15px regular
- text "Continue" (e80): 360x44px, background rgb(13,26,38), radius 8px, text rgb(250,252,254) 15px bold
- text "https://auth.openai.com/log-in" (e68): 767x34px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 0px 12px 0px 12px, text rgb(27,90,153) 13.5px regular
- and 12 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-chip-grey-text) = #33414f
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- background: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-surface-card) = #fafcfe
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-error-fill) = #d9373f
- background: var(--hx-color-primary-fill) = #f3c33b
- icon: var(--hx-color-text-dialog) = #1a2330
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x740: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "https://auth.openai.com/log-in" (p1) at 36,88, 195x17px
- text "Take over" (p2) at 79,141, 68x18px
- text "End session" (p3) at 246,141, 86x18px
- text "Email address" (p4) at 33,368, 88x16px
- text "Personal account" (p5) at 48,407, 125x18px
- text "Continue" (p6) at 161,473, 68x18px
- text "Hidden on daniel-primary-mbp · agent driving ..." (p7) at 28,692, 334x32px
- button "Back" (p8) at 23,23, 44x44px
- button "Forward" (p9) at 71,23, 44x44px
- button "Reload" (p10) at 119,23, 44x44px
- button "Type" (p11) at 323,23, 44x44px
- textbox "Address" (p12) at 23,75, 344x44px
- button "https://auth.openai.com/log-in" (p1) at 36,88, 195x18px
- button "Take over" (p2) at 23,127, 180x46px
- button "End session" (p3) at 211,127, 156x46px
- textbox "Email address" (p16) at 33,391, 324x52px
- button "Continue" (p6) at 33,457, 324x52px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Harness Hub" (e6)
- text "Home" (e11)
- text "Tasks" (e17)
- text "3" (e18)
- text "Reminders" (e23)
- text "2" (e24)
- text "Agents" (e29)
- text "Projects" (e33)
- text "Scheduled" (e38)
- text "Plans" (e43)
- text "Settings" (e50)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Browser toolbar: p1, p2, p3, p8, p9, p10, p11
- Remote login card: p4, p5, p6, p16
- Session status footer: p7
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

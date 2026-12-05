Contract rows, fixed by the build before you started (design element, kind, example value):
- e85 text "Projects"
- e94 text "Devices"
- e103 text "Settings"
- e111 text "Download"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Projects" (e83): <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
- icon beside "Projects" (e86) and 3 more like it: <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>
- icon beside "Devices" (e91): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
- icon beside "Settings" (e100): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>
- icon beside "Download" (e109): <svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>
- 15px text: "Projects", "Devices", "Settings", "Download"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Projects" (e85): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px regular
- text "Devices" (e94): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px regular
- text "Settings" (e103): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px regular
- text "Download" (e111): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x640: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Projects" (p3) at 63,192, 59x18px
- text "Devices" (p4) at 63,252, 57x18px
- text "Settings" (p5) at 63,312, 60x18px
- text "Download" (p6) at 63,372, 71x18px
- button "Projects" (p3) at 16,175, 358x52px
- button "Devices" (p4) at 16,235, 358x52px
- button "Settings" (p5) at 16,295, 358x52px
- button "Download" (p6) at 16,355, 358x52px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

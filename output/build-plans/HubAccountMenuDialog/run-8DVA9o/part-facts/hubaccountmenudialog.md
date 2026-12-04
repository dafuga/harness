Contract rows, fixed by the build before you started (design element, kind, example value):
- e78 text "Ada Example"
- e85 text "Projects"
- e94 text "Devices"
- e103 text "Settings"
- e111 text "Download"
- e115 text "Sign out"
- e115 button "Sign out"
- e69 text "Menu"
- e70 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- text "Sign out" (e115): background var(--hx-color-chip-need)
- button "Sign out" (e115): background var(--hx-color-chip-need)
- one box (e67) around the 8 rows from text "Menu" (e69) to button "Sign out" (e115)
- icon beside "Ada Example" (e75): <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>; 22x22px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e74) of 44x44px, background var(--hx-color-primary-soft) = #fcf2d4, border 1px solid rgb(205,198,162), radius pill
- icon beside "Projects" (e83): <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e82) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Projects" (e86) and 3 more like it: <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Devices" (e91): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e90) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Settings" (e100): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e99) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Download" (e109): <svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e108) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Sign out Sign out" (e116): <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>; 18x18px; colour var(--hx-color-error-ink) = #a1181f
- icon beside "Menu" (e71): <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>; 16x16px; colour var(--hx-color-text-dialog) = #1a2330
- 18px text: "Menu"
- 16px text: "Ada Example"
- 15px text: "Projects", "Devices", "Settings", "Download", "Sign out"
- button "Close" (e70): its box is drawn 36x36px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Close" (e70): 36x36px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px
- text "Ada Example" (e78): 399x89px, border-bottom 1px solid rgb(207,214,224), square corners, padding 22px 24px 22px 24px, text rgb(26,35,48) 16px, font-weight 600, letter-spacing normal, line-height 22.4px (1.4)
- text "Sign out" (e115): 351x44px, background rgb(243,221,225), border 1px solid rgb(205,198,162), radius 10px, padding 0px 16px 0px 16px, text rgb(161,24,31) 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Projects" (e85): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Devices" (e94): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Settings" (e103): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Download" (e111): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Menu" (e69): text rgb(26,35,48) 18px, font-weight 600, letter-spacing normal, line-height 25.2px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- background: var(--hx-color-chip-need) = #f3dde1 (board #f6d9dc)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- icon: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- background: var(--hx-color-background) = #f2efe3
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)
- icon: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- icon: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x640: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Menu" (p1) at 16,27, 53x23px: 20px, font-weight 700, letter-spacing normal, line-height normal
- text "Ada Example" (p2) at 83,115, 100x18px: 16px, font-weight 700, letter-spacing normal, line-height normal
- text "Projects" (p3) at 63,192, 59x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Devices" (p4) at 63,252, 57x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Settings" (p5) at 63,312, 60x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Download" (p6) at 63,372, 71x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Sign out" (p7) at 63,432, 59x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- button "Close" (p8) at 330,16, 44x44px
- button "Projects" (p3) at 16,175, 358x52px
- button "Devices" (p4) at 16,235, 358x52px
- button "Settings" (p5) at 16,295, 358x52px
- button "Download" (p6) at 16,355, 358x52px
- button "Sign out" (p7) at 16,415, 358x52px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Account summary: p2
- Account navigation list: p3, p4, p5, p6
- Sign-out footer: p7
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

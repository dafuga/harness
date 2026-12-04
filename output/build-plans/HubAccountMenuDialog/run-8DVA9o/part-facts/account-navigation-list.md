Contract rows, fixed by the build before you started (design element, kind, example value):
- e85 text "Projects"
- e94 text "Devices"
- e103 text "Settings"
- e111 text "Download"

Look, read from the approved design by script and judged by the shared tester:
- icon beside "Projects" (e83): <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e82) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Projects" (e86) and 3 more like it: <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Devices" (e91): <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e90) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Settings" (e100): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e99) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- icon beside "Download" (e109): <svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00; on a tile (e108) of 34x34px, background var(--hx-color-background) = #f2efe3, radius 8px
- 15px text: "Projects", "Devices", "Settings", "Download"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Projects" (e85): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Devices" (e94): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Settings" (e103): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
- text "Download" (e111): 367x60px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 10px, padding 12px 12px 12px 12px, text rgb(26,35,48) 15px, font-weight 500, letter-spacing normal, line-height 21px (1.4)
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-dialog) = #1a2330
- icon: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- background: var(--hx-color-background) = #f2efe3
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x640: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Projects" (p3) at 63,192, 59x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Devices" (p4) at 63,252, 57x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Settings" (p5) at 63,312, 60x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- text "Download" (p6) at 63,372, 71x18px: 15px, font-weight 600, letter-spacing normal, line-height normal
- button "Projects" (p3) at 16,175, 358x52px
- button "Devices" (p4) at 16,235, 358x52px
- button "Settings" (p5) at 16,295, 358x52px
- button "Download" (p6) at 16,355, 358x52px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

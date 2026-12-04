Contract rows, fixed by the build before you started (design element, kind, example value):
- e194 text "for openai.com on daniel-primary-mbp"
- e196 text "Rotate OpenAI key"
- e203 text "Password for Personal account"
- e208 text "Nothing you type is recorded or logged; the agent sees only that the step finished."
- e210 text "Not now"
- e210 button "Not now"
- e218 text "Take over with Touch ID"
- e192 text "The agent needs you to enter a password"

Look, read from the approved design by script and judged by the shared tester:
- text "Take over with Touch ID" (e218): background var(--hx-color-primary)
- one box (e190) around the 7 rows from text "The agent needs you to enter a password" (e192) to text "Take over with Touch ID" (e218)
- one box (e195) around the 2 rows from text "Rotate OpenAI key" (e196) to text "Password for Personal account" (e203)
- icon beside "Password for Personal account" (e198): <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9"/><path d="M17 6l3 3"/><path d="M14 9l2 2"/></svg>; 18x18px; colour var(--hx-color-primary-ink) = #6b4a00
- icon beside "Nothing you type is recorded or logged; the a..." (e205): <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>; 15x15px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Take over with Touch ID" (e212): 18x18px; colour var(--hx-color-primary-contrast) = #ffffff
- 20px text: "The agent needs you to enter ..."
- 15px text: "for openai.com on daniel-prim...", "Password for Personal account"
- 14px text: "Not now", "Take over with Touch ID"
- 13px text: "Rotate OpenAI key", "Nothing you type is recorded ..."
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Not now" (e210): 90x39px, background rgb(250,252,254), border 1px solid rgb(178,184,191), radius 10px, padding 10px 16px 10px 16px, text rgb(13,26,38) 14px bold
- text "Rotate OpenAI key" (e196): 137x26px, background rgb(227,230,235), radius pill, padding 4px 10px 4px 10px, text rgb(51,65,79) 13px bold
- text "Take over with Touch ID" (e218): 219x40px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 10px, padding 10px 16px 10px 16px, text rgb(255,255,255) 14px bold
- text "Password for Personal account" (e203): text rgb(13,26,38) 15px bold
- text "for openai.com on daniel-primary-mbp" (e194): text rgb(51,65,79) 15px regular
- text "The agent needs you to enter a password" (e192): text rgb(13,26,38) 20px bold
- text "Nothing you type is recorded or logged; the a..." (e208): text rgb(86,96,106) 13px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- background: var(--hx-color-chip-grey) = #e3e6eb
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- icon: var(--hx-color-primary-ink) = #6b4a00
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)
- icon: var(--hx-color-primary-contrast) = #ffffff

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x620: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "The agent needs you to enter a password" (p1) at 66,34, 289x48px
- text "for openai.com on daniel-primary-mbp" (p2) at 18,102, 265x18px
- text "Rotate OpenAI key" (p3) at 33,148, 133x18px
- text "Password for Personal account" (p4) at 73,213, 221x18px
- text "Nothing you type is recorded or logged; the a..." (p5) at 20,264, 334x35px
- text "Take over with Touch ID" (p6) at 120,498, 178x18px
- text "Not now" (p7) at 164,560, 62x18px
- dialog "The agent needs you to enter a password" (p1) at 0,0, 390x620px
- button "Take over with Touch ID" (p6) at 18,482, 354x52px
- button "Not now" (p7) at 18,544, 354x52px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Request summary: p2, p3, p4
- Privacy note: p5
- Decision actions: p6, p7
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

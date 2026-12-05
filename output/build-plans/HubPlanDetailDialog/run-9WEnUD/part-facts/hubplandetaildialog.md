Contract rows, fixed by the build before you started (design element, kind, example value):
- e200 text "[stage and planning details]"
- e202 text "Steps · [done] of [total] complete"
- e208 text "[step title]"
- e213 text "[step title]"
- e217 text "[step title]"
- e221 text "[step title]"
- e193 text "[plan title]"
- e194 text "[project name] · [state label]"
- e195 button "Close"

Look, read from the approved design by script and judged by the shared tester:
- one box (e190) around the 9 rows from text "[plan title]" (e193) to text "[step title]" (e221)
- icon beside "[step title]" (e205) and 1 more like it: <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="7.5"/><path d="M5.5 9.2l2.4 2.4 4.6-5"/></svg>; 18x18px; colour var(--hx-color-success-ink) = #0c6645
- icon beside "[step title]" (e215) and 1 more like it: <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="9" r="7.5"/></svg>; 18x18px; colour var(--hx-color-text-muted) = #56606a
- icon beside "[plan title] [project name] · [state label]" (e196): <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>; 14x14px; colour var(--hx-color-text-dialog) = #1a2330
- 20px text: "[plan title]"
- 15px text: "Steps · [done] of [total] com..."
- 14px text: "[stage and planning details]", "[step title]"
- 13px text: "[project name] · [state label]"
- button "Close" (e195): its box is drawn 32x32px
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- button "Close" (e195): 32x32px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 1px 6px 1px 6px
- text "[step title]" (e208): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px regular
- text "[step title]" (e213): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px regular
- text "[step title]" (e217): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px regular
- text "[step title]" (e221): 630x44px, background rgb(250,252,254), border 1px solid rgb(207,214,224), radius 8px, padding 12px 14px 12px 14px, text rgb(26,35,48) 14px regular
- text "[stage and planning details]" (e200): 630x50px, background rgb(241,238,222), border 1px solid rgb(201,196,172), radius 10px, padding 16px 18px 16px 18px, text rgb(26,35,48) 14px regular
- text "[project name] · [state label]" (e194): text rgb(86,96,106) 13px regular
- text "[plan title]" (e193): text rgb(26,35,48) 20px bold
- text "Steps · [done] of [total] complete" (e202): text rgb(26,35,48) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-ask) = #f1eede (board #f2eedf)
- border: var(--hx-color-option-line) = #c9c4ac (board #d9d5c4)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-surface-card) = #fafcfe
- border: var(--hx-color-surface-card-line) = #cfd6e0
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- icon: var(--hx-color-success-ink) = #0c6645
- icon: var(--hx-color-text-muted) = #56606a (board #6f7683)
- icon: var(--hx-color-text-dialog) = #1a2330

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x640: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "[plan title]" (p1) at 16,29, 121x24px
- text "[project name] · [state label]" (p2) at 16,62, 202x16px
- text "[stage and planning details]" (p3) at 59,130, 197x16px
- text "Steps · [done] of [total] complete" (p4) at 16,180, 284x18px
- text "[step title]" (p5) at 65,225, 78x18px
- dialog "[plan title]" (p1) at 0,0, 390x640px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- button "Close" (e195)
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Stage and planning details: p3
- Steps: p4, p5
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

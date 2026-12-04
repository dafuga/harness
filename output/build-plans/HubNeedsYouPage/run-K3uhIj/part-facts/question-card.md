Contract rows, fixed by the build before you started (design element, kind, example value):
- e60 text "Atlas · release"
- e61 text "12 min ago"
- e65 text "Deploy the Atlas release candidate to production now?"
- e68 text "Deploy now"
- e69 text "Recommended"
- e71 text "Wait until morning"

Look, read from the approved design by script and judged by the shared tester:
- text "Atlas · release" (e60): background var(--hx-color-info-soft)
- text "Recommended" (e69): background var(--hx-color-chip-run)
- e67, about 341x37px: painted yellow (hue 46)
- one box (e58) around the 6 rows from text "Atlas · release" (e60) to text "Wait until morning" (e71)
- one box (e67) around the 2 rows from text "Deploy now" (e68) to text "Recommended" (e69)
- icon beside "12 min ago 12 min ago" (e62): <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
- 16px text: "Deploy the Atlas release cand..."
- 13px text: "Deploy now", "Wait until morning"
- 12px text: "Atlas · release", "12 min ago"
- 11px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- this part (e58): 375x245px, background rgb(242,245,250), border 1px solid rgb(207,214,224), radius 12px, padding 16px 16px 16px 16px
- text "Recommended" (e69): 107x20px, background rgb(212,238,226), radius pill, padding 0px 8px 0px 8px, text rgb(12,102,69) 11px bold
- text "Atlas · release" (e60): 115x24px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Wait until morning" (e71): 341x36px, border 1px solid rgb(207,214,224), radius 8px, padding 6px 12px 6px 12px, text rgb(13,26,38) 13px regular
- text "Deploy now" (e68): text rgb(13,26,38) 13px regular
- text "12 min ago" (e61): text rgb(86,96,106) 12px regular
- text "Deploy the Atlas release candidate to product..." (e65): text rgb(13,26,38) 16px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- text: var(--hx-color-info-ink) = #1b5a99
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1280: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

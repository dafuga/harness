Contract rows, fixed by the build before you started (design element, kind, example value):
- e60 text "Atlas · release"
- e61 text "12 min ago"
- e65 text "Deploy the Atlas release candidate to production now?"
- e68 text "Deploy now"
- e69 text "Recommended"
- e71 text "Wait until morning"
- e74 text "Borealis · tasks page"
- e75 text "1 h ago"
- e79 text "Which layout should the Tasks page use on desktop?"
- e82 text "Three columns"
- e83 text "Recommended"
- e85 text "One list"
- e87 text "Table"
- e90 text "Cinder · sign-up test"
- e91 text "3 h ago"
- e95 text "Spend up to $5 on load tests before launch?"
- e98 text "Run the tests"
- e99 text "Recommended"
- e101 text "Skip them"

Look, read from the approved design by script and judged by the shared tester:
- text "Atlas · release" (e60): background var(--hx-color-info-soft)
- text "Recommended" (e69): background var(--hx-color-chip-run)
- text "Borealis · tasks page" (e74): background var(--hx-color-info-soft)
- text "Recommended" (e83): background var(--hx-color-chip-run)
- text "Cinder · sign-up test" (e90): background var(--hx-color-info-soft)
- text "Recommended" (e99): background var(--hx-color-chip-run)
- e81, about 342x37px: painted yellow (hue 46)
- one box (e58) around the 6 rows from text "Atlas · release" (e60) to text "Wait until morning" (e71)
- one box (e67) around the 2 rows from text "Deploy now" (e68) to text "Recommended" (e69)
- one box (e72) around the 7 rows from text "Borealis · tasks page" (e74) to text "Table" (e87)
- one box (e81) around the 2 rows from text "Three columns" (e82) to text "Recommended" (e83)
- one box (e88) around the 6 rows from text "Cinder · sign-up test" (e90) to text "Skip them" (e101)
- one box (e97) around the 2 rows from text "Run the tests" (e98) to text "Recommended" (e99)
- icon beside "12 min ago 12 min ago" (e62) and 2 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
- 16px text: "Deploy the Atlas release cand...", "Which layout should the Tasks...", "Spend up to $5 on load tests ..."
- 13px text: "Deploy now", "Wait until morning", "Three columns", "One list", "Table", "Run the tests" and 1 more
- 12px text: "Atlas · release", "12 min ago", "Borealis · tasks page", "1 h ago", "Cinder · sign-up test", "3 h ago"
- 11px text: "Recommended"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Recommended" (e69): 107x20px, background rgb(212,238,226), radius pill, padding 0px 8px 0px 8px, text rgb(12,102,69) 11px bold
- text "Recommended" (e99): 107x20px, background rgb(212,238,226), radius pill, padding 0px 8px 0px 8px, text rgb(12,102,69) 11px bold
- text "Recommended" (e83): 107x20px, background rgb(212,238,226), radius pill, padding 0px 8px 0px 8px, text rgb(12,102,69) 11px bold
- text "Atlas · release" (e60): 115x24px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Cinder · sign-up test" (e90): 156x24px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Borealis · tasks page" (e74): 160x24px, background rgb(232,243,255), radius pill, padding 0px 9px 0px 9px, text rgb(27,90,153) 12px bold
- text "Wait until morning" (e71): 341x36px, border 1px solid rgb(207,214,224), radius 8px, padding 6px 12px 6px 12px, text rgb(13,26,38) 13px regular
- text "Skip them" (e101): 341x36px, border 1px solid rgb(207,214,224), radius 8px, padding 6px 12px 6px 12px, text rgb(13,26,38) 13px regular
- text "One list" (e85): 341x36px, border 1px solid rgb(207,214,224), radius 8px, padding 6px 12px 6px 12px, text rgb(13,26,38) 13px regular
- text "Table" (e87): 341x36px, border 1px solid rgb(207,214,224), radius 8px, padding 6px 12px 6px 12px, text rgb(13,26,38) 13px regular
- and 9 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- background: var(--hx-color-info-soft) = #e8f3ff (board #d7e7f8)
- text: var(--hx-color-info-ink) = #1b5a99
- text: var(--hx-color-text-muted) = #56606a (board #5a6674)
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-chip-run) = #d4eee2 (board #d2efe1)
- text: var(--hx-color-success-ink) = #0c6645
- border: var(--hx-color-surface-card-line) = #cfd6e0 (board #d4dae3)
- background: var(--hx-color-primary-tint) = #fbebbc (board #f6e7b4)

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1280: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Borealis · tasks page" (p11) at 31,402, 153x15px
- text "1 h ago" (p12) at 310,402, 49x15px
- text "Which layout should the Tasks page use on des..." (p13) at 31,428, 324x41px
- text "Three columns" (p14) at 44,494, 111x18px
- text "One list" (p16) at 44,548, 57x18px
- text "Table" (p17) at 44,602, 39x18px
- text "Cinder · sign-up test" (p18) at 31,677, 150x15px
- text "3 h ago" (p19) at 310,677, 49x15px
- text "Spend up to $5 on load tests before launch?" (p20) at 31,703, 325x40px
- text "Run the tests" (p21) at 44,768, 100x18px
- text "Skip them" (p23) at 44,822, 76x18px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

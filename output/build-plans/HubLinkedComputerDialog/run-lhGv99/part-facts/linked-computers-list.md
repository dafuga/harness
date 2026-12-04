Contract rows, fixed by the build before you started (design element, kind, example value):
- e57 text "Office Mac"
- e60 text "Online"
- e61 text "Connect"
- e61 button "Connect to Office Mac"

Look, read from the approved design by script and judged by the shared tester:
- text "Online" (e60): background var(--hx-color-chip-run)
- text "Connect" (e61): background var(--hx-color-primary)
- button "Connect to Office Mac" (e61): background var(--hx-color-primary), filled yellow (hue 42)
- e59, about 7x6px: painted green (hue 158)
- icon beside "Office Mac Online" (e53): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
- 15px text: "Office Mac"
- 14px text: "Connect"
- 12px text: "Online"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Online" (e60): 70x21px, background rgb(212,238,226), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px bold
- text "Connect" (e61): 91x34px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 14px bold
- text "Office Mac" (e57): text rgb(26,35,48) 15px bold
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- background: var(--hx-color-chip-run-text) = #0c6645

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

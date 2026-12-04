Contract rows, fixed by the build before you started (design element, kind, example value):
- e57 text "Office Mac"
- e60 text "Online"
- e61 text "Connect"
- e61 button "Connect to Office Mac"
- e5 text "Harness Hub"
- e11 text "Home"
- e16 text "Tasks"
- e21 text "Reminders"
- e26 text "Agents"
- e30 text "Projects"
- e35 text "Scheduled"
- e39 text "Plans"
- e45 text "Settings"

Look, read from the approved design by script and judged by the shared tester:
- text "Online" (e60): background var(--hx-color-chip-run)
- text "Connect" (e61): background var(--hx-color-primary)
- button "Connect to Office Mac" (e61): background var(--hx-color-primary), filled yellow (hue 42)
- one box (e47) around the 3 rows from text "Office Mac" (e57) to button "Connect to Office Mac" (e61)
- icon beside "Office Mac Online" (e53): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
- icon beside "Home" (e9): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>
- icon beside "Tasks" (e13): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/></svg>
- icon beside "Reminders" (e18): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>
- icon beside "Agents" (e23): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>
- icon beside "Projects" (e28): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 6h6l2 2h10v11H3z"/></svg>
- icon beside "Scheduled" (e32): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
- icon beside "Plans" (e37): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 6h14M5 12h14M5 18h9"/></svg>
- icon beside "Settings" (e42): <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/></svg>
- 16px text: "Harness Hub"
- 15px text: "Office Mac"
- 14px text: "Connect", "Home", "Tasks", "Reminders", "Agents", "Projects" and 3 more
- 12px text: "Online"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Online" (e60): 70x21px, background rgb(212,238,226), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px bold
- text "Connect" (e61): 91x34px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 14px bold
- text "Plans" (e39): text rgb(51,65,79) 14px regular
- text "Tasks" (e16): text rgb(51,65,79) 14px regular
- text "Home" (e11): text rgb(51,65,79) 14px regular
- text "Agents" (e26): text rgb(51,65,79) 14px regular
- text "Projects" (e30): text rgb(51,65,79) 14px regular
- text "Settings" (e45): text rgb(51,65,79) 14px regular
- text "Reminders" (e21): text rgb(51,65,79) 14px regular
- text "Scheduled" (e35): text rgb(51,65,79) 14px regular
- and 2 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff
- text: var(--hx-color-chip-grey-text) = #33414f

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x600: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Linked computers" (p1) at 16,20, 184x26px
- text "Office Mac" (p2) at 85,86, 86x20px
- text "Online" (p3) at 203,88, 41x16px
- text "Connect" (p4) at 163,142, 64x18px
- button "Connect to Office Mac" (p5) at 33,129, 324x44px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Harness Hub" (e5)
- text "Home" (e11)
- text "Tasks" (e16)
- text "Reminders" (e21)
- text "Agents" (e26)
- text "Projects" (e30)
- text "Scheduled" (e35)
- text "Plans" (e39)
- text "Settings" (e45)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

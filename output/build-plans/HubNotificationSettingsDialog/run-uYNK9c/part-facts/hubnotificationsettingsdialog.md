Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 text "One notification covers every open decision. It is sent when a new one appears, then every 15 minutes while any stays open."
- e200 text "Quiet hours (Lisbon time)"
- e206 text "From"
- e208 text "22:00"
- e213 text "Until"
- e215 text "07:00"
- e223 text "Last delivery status line (wording comes from lastDelivery in hubHomeNotificationText; that file is not in the source)"
- e225 text "Turn off on this device"
- e232 text "Save"
- e196 text "Notifications"

Look, read from the approved design by script and judged by the shared tester:
- text "Save" (e232): background var(--hx-color-primary)
- one box (e190) around the 10 rows from text "Notifications" (e196) to text "Save" (e232)
- one box (e199) around the 5 rows from text "Quiet hours (Lisbon time)" (e200) to text "07:00" (e215)
- icon beside "Quiet hours (Lisbon time) Quiet hours (Lisbon..." (e202): <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
- icon beside "22:00 22:00" (e209) and 1 more like it: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
- icon beside "Last delivery status line (wording comes from..." (e220): <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>
- icon beside "Notifications" (e193): <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
- 20px text: "Notifications"
- 14px text: "One notification covers every...", "Quiet hours (Lisbon time)", "22:00", "07:00"
- 13px text: "Last delivery status line (wo...", "Turn off on this device", "Save"
- 12px text: "From", "Until"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Save" (e232): 64x36px, background rgb(117,82,0), border 1px solid rgb(117,82,0), radius 8px, padding 0px 16px 0px 16px, text rgb(255,255,255) 13px bold
- text "Turn off on this device" (e225): 195x36px, background rgb(250,252,254), border 1px solid rgb(178,184,191), radius 8px, padding 0px 16px 0px 16px, text rgb(26,35,48) 13px bold
- text "22:00" (e208): 206x38px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(26,35,48) 14px regular
- text "07:00" (e215): 206x38px, background rgb(242,245,250), border 1px solid rgb(178,184,191), radius 8px, padding 0px 12px 0px 12px, text rgb(26,35,48) 14px regular
- text "Last delivery status line (wording comes from..." (e223): 463x62px, background rgb(227,230,235), radius 8px, padding 12px 14px 12px 14px, text rgb(68,77,88) 13px regular
- text "Notifications" (e196): text rgb(26,35,48) 20px bold
- text "From" (e206): text rgb(86,96,106) 12px bold
- text "Until" (e213): text rgb(86,96,106) 12px bold
- text "Quiet hours (Lisbon time)" (e200): text rgb(26,35,48) 14px bold
- text "One notification covers every open decision. ..." (e198): text rgb(51,65,79) 14px regular
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-chip-grey-text) = #33414f
- text: var(--hx-color-text-dialog) = #1a2330
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- background: var(--hx-color-surface) = #f2f5fa
- border: var(--hx-color-border-strong) = #b2b8bf (board #a9b1bb)
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58
- background: var(--hx-color-surface-card) = #fafcfe
- background: var(--hx-gold) = #755200
- border: var(--hx-gold) = #755200
- text: var(--hx-color-primary-contrast) = #ffffff

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x720: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Notifications" (p1) at 52,31, 129x26px
- text "One notification covers every open decision. ..." (p2) at 20,95, 331x61px
- text "Quiet hours (Lisbon time)" (p3) at 73,197, 193x18px
- text "From" (p4) at 37,237, 35x17px
- text "22:00" (p5) at 52,277, 44x18px
- text "Until" (p6) at 37,323, 32x17px
- text "07:00" (p7) at 52,363, 44x18px
- text "Last delivery status line (wording comes from..." (p8) at 63,444, 274x78px
- text "Save" (p9) at 177,604, 36x18px
- text "Turn off on this device" (p10) at 124,662, 168x18px
- dialog "Notifications" (p1) at 0,0, 390x720px
- textbox "22:00" (p5) at 37,262, 316x48px
- textbox "07:00" (p7) at 37,349, 316x48px
- button "Save" (p9) at 20,590, 350x48px
- button "Turn off on this device" (p10) at 20,648, 350x48px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Intro description: p2
- Quiet hours: p3, p6, p7
- Last delivery status: p8
- Turn off on this device action: p10
- Save action: p9
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

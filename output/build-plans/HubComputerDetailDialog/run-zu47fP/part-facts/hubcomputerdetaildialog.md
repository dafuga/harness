Contract rows, fixed by the build before you started (design element, kind, example value):
- e198 text "{reason} · {reason}"
- e199 text "CPU {cpu}% / {cpu target}% · RAM {ram}% / {ram target}% target"
- e204 text "{pressure message}"
- e207 text "RAM"
- e208 text "{free} GB free of {total} GB"
- e210 text "CPU · 1 minute"
- e211 text "{load} load / {cores} · {free} estimated free cores"
- e213 text "Startup disk"
- e214 text "{free} GB free"
- e216 text "Running sessions"
- e218 text "{session title}"
- e218 link "{session title}"
- e219 text "From {origin}"
- e220 text "{count} without listed details"
- e192 text "{computer name}"
- e193 text "{status}"

Look, read from the approved design by script and judged by the shared tester:
- text "{pressure message}" (e204): background var(--hx-color-primary-soft)
- text "From {origin}" (e219): background var(--hx-color-chip-run)
- one box (e190) around the 15 rows from text "{computer name}" (e192) to text "{count} without listed details" (e220)
- one box (e197) around the 3 rows from text "{reason} · {reason}" (e198) to text "{pressure message}" (e204)
- one box (e205) around the 6 rows from text "RAM" (e207) to text "{free} GB free" (e214)
- one box (e215) around the 4 rows from text "Running sessions" (e216) to text "{count} without listed details" (e220)
- one box (e217) around the 2 rows from text "{session title}" (e218) to text "From {origin}" (e219)
- icon beside "{pressure message}" (e201): <svg viewBox="0 0 16 16"><path d="M8 1.5 15 14H1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6v4M8 11.5v1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
- icon beside "{status} {status}" (e194): <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>
- 20px text: "{computer name}"
- 15px text: "Running sessions"
- 14px text: "{reason} · {reason}", "CPU {cpu}% / {cpu target}% · ...", "{pressure message}", "RAM", "{free} GB free of {total} GB", "CPU · 1 minute" and 5 more
- 12px text: "From {origin}", "{status}"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "From {origin}" (e219): 93x21px, background rgb(212,238,226), radius pill, padding 2px 8px 2px 8px, text rgb(12,102,69) 12px bold
- text "{status}" (e193): 85x23px, background rgb(227,230,235), radius pill, padding 3px 10px 3px 10px, text rgb(68,77,88) 12px bold
- text "{pressure message}" (e204): 552x42px, background rgb(252,242,212), border 1px solid rgb(205,198,162), radius 8px, padding 10px 12px 10px 12px, text rgb(107,74,0) 14px regular
- text "RAM" (e207): text rgb(86,96,106) 14px bold
- text "Startup disk" (e213): text rgb(86,96,106) 14px bold
- text "{free} GB free" (e214): text rgb(26,35,48) 14px regular
- text "{session title}" (e218): text rgb(27,90,153) 14px bold
- text "CPU · 1 minute" (e210): text rgb(86,96,106) 14px bold
- text "{free} GB free of {total} GB" (e208): text rgb(26,35,48) 14px regular
- text "{computer name}" (e192): text rgb(26,35,48) 20px bold
- and 5 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-error-ink) = #a1181f (board #a3222e)
- text: var(--hx-color-text-dialog) = #1a2330
- background: var(--hx-color-primary-soft) = #fcf2d4 (board #f1e9cf)
- border: var(--hx-color-ask-line) = #cdc6a2 (board #d6c48a)
- text: var(--hx-color-primary-ink) = #6b4a00 (board #8a6a10)
- text: var(--hx-color-text-muted) = #56606a (board #6f7683)
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-chip-run) = #d4eee2 (board #cdeee0)
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-chip-grey) = #e3e6eb (board #e3e6ea)
- text: var(--hx-color-text-paused) = #444d58

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x1000: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "{computer name}" (p1) at 72,31, 150x21px
- text "{status}" (p2) at 96,61, 47x15px
- text "{reason} · {reason}" (p3) at 31,114, 120x17px
- text "CPU {cpu}% / {cpu target}% · RAM {ram}% / {ra..." (p4) at 31,144, 316x36px
- text "{pressure message}" (p5) at 71,203, 128x17px
- text "RAM" (p6) at 31,281, 28x15px
- text "{free} GB free of {total} GB" (p7) at 31,301, 179x17px
- text "CPU · 1 minute" (p8) at 31,343, 88x15px
- text "{load} load / {cores} · {free} estimated free..." (p9) at 31,363, 326x17px
- text "Startup disk" (p10) at 31,404, 74x15px
- text "{free} GB free" (p11) at 31,424, 92x17px
- text "Running sessions" (p12) at 31,495, 136x18px
- text "{session title}" (p13) at 31,538, 92x17px
- text "From {origin}" (p14) at 141,539, 77x15px
- text "{count} without listed details" (p17) at 31,634, 184x17px
- button "{session title}" (p13) at 31,537, 92x20px
These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:
- Computer status: p3, p4, p5
- Resource usage: p6, p7, p8, p9, p10, p11
- Running sessions: p12, p13, p14, p17
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

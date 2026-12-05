Contract rows, fixed by the build before you started (design element, kind, example value):
- e59 text "openai.com - Sign in"
- e64 text "daniel-primary-mbp"
- e66 text "Task"
- e67 text "Rotate OpenAI key"
- e69 text "live"
- e72 text "Started"
- e73 text "23:41"
- e74 text "Open viewer"
- e74 button "Open viewer"
- e84 text "github.com/settings/tokens"
- e84 link "github.com/settings/tokens"
- e89 text "harbor-mbp-2"
- e91 text "Session for"
- e92 text "Harness UI Work"
- e94 text "idle 6 min"
- e97 text "Started"
- e98 text "23:12"
- e99 text "Open viewer"
- e99 button "Open viewer"
- e109 text "staging.buildflexity.com/admin"
- e109 link "staging.buildflexity.com/admin"
- e114 text "daniel-primary-mbp"
- e116 text "Task"
- e117 text "BuildFlexity staging deploy"
- e119 text "live"
- e122 text "Started"
- e123 text "22:58"
- e124 text "Open viewer"
- e124 button "Open viewer"

Look, read from the approved design by script and judged by the shared tester:
- text "live" (e69): background var(--hx-color-success-soft)
- text "idle 6 min" (e94): background var(--hx-color-warning-soft)
- text "live" (e119): background var(--hx-color-success-soft)
- e70, about 6x7px: painted green (hue 158)
- e95, about 6x7px: painted orange (hue 38)
- one box (e54) around the 8 rows from text "openai.com - Sign in" (e59) to button "Open viewer" (e74): 1148x73px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px, padding 16px 20px 16px 20px
- one box (e78) around the 8 rows from text "github.com/settings/tokens" (e84) to button "Open viewer" (e99): 1148x73px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px, padding 16px 20px 16px 20px
- one box (e103) around the 8 rows from text "staging.buildflexity.com/admin" (e109) to button "Open viewer" (e124): 1148x73px, background rgb(242,245,250), border 1px solid rgb(210,214,220), radius 12px, padding 16px 20px 16px 20px
- icon beside "openai.com - Sign in" (e56) and 2 more like it: <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c2 2.2 2 8.8 0 11M8 2.5c-2 2.2-2 8.8 0 11"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "daniel-primary-mbp" (e61) and 2 more like it: <svg viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1.5"/><path d="M6 13.5h4M8 11v2.5"/></svg>; 16x16px; colour var(--hx-color-text-muted) = #56606a
- icon beside "Open viewer Open viewer" (e75) and 2 more like it: <svg viewBox="0 0 16 16"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"/><circle cx="8" cy="8" r="2"/></svg>; 16x16px; colour var(--hx-color-text) = #0d1a26
- 14px text: "openai.com - Sign in", "daniel-primary-mbp", "Rotate OpenAI key", "23:41", "github.com/settings/tokens", "harbor-mbp-2" and 6 more
- 13px text: "Open viewer"
- 12px text: "Task", "live", "Started", "Session for", "idle 6 min" and 3 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "live" (e69): 54x25px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "live" (e119): 54x25px, background rgb(218,247,237), border 1px solid rgb(167,204,193), radius pill, padding 3px 10px 3px 10px, text rgb(12,102,69) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "idle 6 min" (e94): 91x25px, background rgb(253,243,228), border 1px solid rgb(250,222,179), radius pill, padding 3px 10px 3px 10px, text rgb(110,76,18) 12px, font-weight 600, letter-spacing normal, line-height 16.8px (1.4)
- text "Open viewer" (e74): 131x34px, background rgb(242,239,227), border 1px solid rgb(178,184,191), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Open viewer" (e99): 131x34px, background rgb(242,239,227), border 1px solid rgb(178,184,191), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Open viewer" (e124): 131x34px, background rgb(242,239,227), border 1px solid rgb(178,184,191), radius 8px, padding 0px 14px 0px 14px, text rgb(13,26,38) 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Started" (e72): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Started" (e97): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "Started" (e122): text rgb(86,96,106) 12px, font-weight 400, letter-spacing normal, line-height 16.8px (1.4)
- text "23:12" (e98): text rgb(13,26,38) 14px, font-weight 600, letter-spacing normal, line-height 19.6px (1.4)
- and 14 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse, a painted box within 2px or 4 percent of its size. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-success-soft) = #daf7ed
- border: var(--hx-color-success-line) = #a7ccc1
- text: var(--hx-color-success-ink) = #0c6645
- background: var(--hx-color-background) = #f2efe3
- border: var(--hx-color-border-strong) = #b2b8bf
- text: var(--hx-color-info-ink) = #1b5a99
- background: var(--hx-color-warning-soft) = #fdf3e4
- border: var(--hx-color-warning-line) = #fadeb3
- text: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-chip-run-text) = #0c6645
- background: var(--hx-color-warning-ink) = #6e4c12
- icon: var(--hx-color-text-muted) = #56606a
- icon: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-surface) = #f2f5fa

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x840: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "openai.com" (p2) at 31,72, 85x18px: 15px, font-weight 700, letter-spacing normal, line-height normal
- text "- Sign in" (p3) at 116,72, 64x18px: 15px, font-weight 700, letter-spacing normal, line-height normal
- text "daniel-primary-mbp" (p4) at 31,92, 121x16px: 13px, font-weight 400, letter-spacing normal, line-height normal
- text "live" (p5) at 328,76, 20x15px: 12px, font-weight 600, letter-spacing normal, line-height normal
- text "Task" (p6) at 31,118, 28x16px: 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Rotate OpenAI key" (p7) at 103,118, 117x16px: 13px, font-weight 600, letter-spacing normal, line-height normal
- text "Started" (p8) at 31,138, 45x16px: 13px, font-weight 400, letter-spacing normal, line-height normal
- text "23:41" (p9) at 103,138, 36x16px: 13px, font-weight 600, letter-spacing normal, line-height normal
- text "github.com/settings/tokens" (p11) at 31,250, 202x18px: 15px, font-weight 700, letter-spacing normal, line-height normal
- text "harbor-mbp-2" (p12) at 31,270, 86x16px: 13px, font-weight 400, letter-spacing normal, line-height normal
- text "idle 6 min" (p13) at 291,254, 57x15px: 12px, font-weight 600, letter-spacing normal, line-height normal
- text "Session for" (p14) at 31,296, 68x16px: 13px, font-weight 400, letter-spacing normal, line-height normal
- text "Harness UI Work" (p15) at 107,296, 105x16px: 13px, font-weight 600, letter-spacing normal, line-height normal
- text "23:12" (p17) at 103,316, 35x16px: 13px, font-weight 600, letter-spacing normal, line-height normal
- text "staging.buildflexity.com/admin" (p19) at 31,428, 227x18px: 15px, font-weight 700, letter-spacing normal, line-height normal
- text "BuildFlexity staging deploy" (p23) at 103,474, 170x16px: 13px, font-weight 600, letter-spacing normal, line-height normal
- text "22:58" (p25) at 103,494, 38x16px: 13px, font-weight 600, letter-spacing normal, line-height normal
- button "openai.com" (p2) at 31,72, 85x18px
- button "github.com/settings/tokens" (p11) at 31,250, 202x18px
- button "staging.buildflexity.com/admin" (p19) at 31,428, 227x18px
Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there. Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps. The tester fails a text size more than 2px off, bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse.
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

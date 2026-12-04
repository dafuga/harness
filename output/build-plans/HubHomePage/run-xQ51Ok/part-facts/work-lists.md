Contract rows, fixed by the build before you started (design element, kind, example value):
- e112 text "Needs you"
- e113 text "3"
- e114 text "Open Tasks"
- e117 text "Approve the Atlas release candidate"
- e118 text "Atlas · asked 40 min ago"
- e119 text "Needs you"
- e122 text "Pick a name for the Birch beta"
- e123 text "Birch · asked 12 min ago"
- e124 text "Needs you"
- e127 text "Sign in to the Cedar store account"
- e128 text "Cedar · asked 5 min ago"
- e129 text "Needs you"
- e132 text "Blocked"
- e133 text "4"
- e134 text "Open Tasks"
- e137 text "Ship the Delta importer"
- e138 text "Delta · waiting on your answer above"
- e139 text "Blocked"
- e142 text "Publish the Birch beta"
- e143 text "Birch · waiting on a name"
- e144 text "Blocked"
- e147 text "Renew the Cedar certificate"
- e148 text "Cedar · waiting on the store login"
- e149 text "Blocked"
- e152 text "Reminders due"
- e153 text "2"
- e154 text "Open Reminders"
- e157 text "Run the weekly approvals"
- e158 text "Work · Atlas · Weekly"
- e159 text "Due now"
- e162 text "Check the Birch payment balance"
- e163 text "Work · Birch · Daily"
- e164 text "Due now"
- e167 text "Computers"
- e168 text "3"
- e169 text "Open Computers"
- e172 text "Laptop"
- e173 text "4 sessions · memory almost full"
- e174 text "Overloaded"
- e177 text "Studio Mac"
- e178 text "3 sessions"
- e179 text "Fine"
- e182 text "Server"
- e183 text "2 sessions"
- e184 text "Fine"

Look, read from the approved design by script and judged by the shared tester:
- text "Needs you" (e119): background var(--hx-color-error-soft)
- text "Needs you" (e124): background var(--hx-color-error-soft)
- text "Needs you" (e129): background var(--hx-color-error-soft)
- text "Blocked" (e139): background var(--hx-color-warning-soft)
- text "Blocked" (e144): background var(--hx-color-warning-soft)
- text "Blocked" (e149): background var(--hx-color-warning-soft)
- text "Due now" (e159): background var(--hx-color-primary-soft)
- text "Due now" (e164): background var(--hx-color-primary-soft)
- text "Overloaded" (e174): background var(--hx-color-primary-soft)
- text "Fine" (e179): background var(--hx-color-success-soft)
- text "Fine" (e184): background var(--hx-color-success-soft)
- one box (e110) around the 12 rows from text "Needs you" (e112) to text "Needs you" (e129)
- one box (e130) around the 12 rows from text "Blocked" (e132) to text "Blocked" (e149)
- one box (e150) around the 9 rows from text "Reminders due" (e152) to text "Due now" (e164)
- one box (e165) around the 12 rows from text "Computers" (e167) to text "Fine" (e184)
- 13px text: "Needs you", "3", "Approve the Atlas release can...", "Pick a name for the Birch beta", "Sign in to the Cedar store ac...", "Blocked" and 13 more
- 11px text: "Open Tasks", "Atlas · asked 40 min ago", "Birch · asked 12 min ago", "Cedar · asked 5 min ago", "Delta · waiting on your answe...", "Birch · waiting on a name" and 9 more
- 10px text: "Needs you", "Blocked", "Due now", "Overloaded", "Fine" and 5 more
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Fine" (e179): 40x20px, background rgb(218,247,237), radius 4px, padding 3px 8px 3px 8px, text rgb(12,102,69) 10px bold
- text "Fine" (e184): 40x20px, background rgb(218,247,237), radius 4px, padding 3px 8px 3px 8px, text rgb(12,102,69) 10px bold
- text "Blocked" (e139): 60x20px, background rgb(253,243,228), radius 4px, padding 3px 8px 3px 8px, text rgb(110,76,18) 10px bold
- text "Blocked" (e144): 60x20px, background rgb(253,243,228), radius 4px, padding 3px 8px 3px 8px, text rgb(110,76,18) 10px bold
- text "Blocked" (e149): 60x20px, background rgb(253,243,228), radius 4px, padding 3px 8px 3px 8px, text rgb(110,76,18) 10px bold
- text "Due now" (e159): 65x20px, background rgb(252,242,212), radius 4px, padding 3px 8px 3px 8px, text rgb(107,74,0) 10px bold
- text "Due now" (e164): 65x20px, background rgb(252,242,212), radius 4px, padding 3px 8px 3px 8px, text rgb(107,74,0) 10px bold
- text "Needs you" (e119): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- text "Needs you" (e124): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- text "Needs you" (e129): 75x20px, background rgb(253,234,235), radius 4px, padding 3px 8px 3px 8px, text rgb(161,24,31) 10px bold
- and 35 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token whose value equals each colour; never write a literal colour.

Colours of this part, each as the token of the app's theme that has its value. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-error-soft) = #fdeaeb
- text: var(--hx-color-error-ink) = #a1181f
- background: var(--hx-color-warning-soft) = #fdf3e4
- text: var(--hx-color-warning-ink) = #6e4c12
- background: var(--hx-color-primary-soft) = #fcf2d4
- text: var(--hx-color-primary-ink) = #6b4a00
- background: var(--hx-color-success-soft) = #daf7ed
- text: var(--hx-color-success-ink) = #0c6645

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "2" (p4) at 323,11, 6x11px
- text "Open Tasks" (p26) at 283,456, 74x15px
- text "Approve the Atlas release candidate" (p27) at 33,497, 193x37px
- text "Atlas · asked 40 min ago" (p28) at 33,540, 148x14px
- text "Pick a name for the Birch beta" (p30) at 33,581, 189x37px
- text "Birch · asked 12 min ago" (p31) at 33,624, 149x14px
- text "Sign in to the Cedar store account" (p33) at 33,664, 192x38px
- text "Cedar · asked 5 min ago" (p34) at 33,707, 146x14px
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Ship the Delta importer" (e137)
- text "Delta · waiting on your answer above" (e138)
- text "Publish the Birch beta" (e142)
- text "Birch · waiting on a name" (e143)
- text "Renew the Cedar certificate" (e147)
- text "Cedar · waiting on the store login" (e148)
- text "Reminders due" (e152)
- text "Open Reminders" (e154)
- text "Run the weekly approvals" (e157)
- text "Work · Atlas · Weekly" (e158)
- text "Due now" (e159)
- text "Check the Birch payment balance" (e162)
- text "Work · Birch · Daily" (e163)
- text "Due now" (e164)
- text "Open Computers" (e169)
- text "Laptop" (e172)
- text "4 sessions · memory almost full" (e173)
- text "Overloaded" (e174)
- text "Studio Mac" (e177)
- text "3 sessions" (e178)
- text "Fine" (e179)
- text "Server" (e182)
- text "2 sessions" (e183)
- text "Fine" (e184)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

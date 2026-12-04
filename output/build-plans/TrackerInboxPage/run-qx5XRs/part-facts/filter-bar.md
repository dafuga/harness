Contract rows, fixed by the build before you started (design element, kind, example value):
- e52 text "Needs you"
- e52 button "Needs you"
- e53 text "3"
- e54 text "Reminders"
- e54 button "Reminders"
- e55 text "2"
- e56 text "All items"
- e56 button "All items"
- e57 text "14"

Look not read by script: this part's crop moved, so its look was not read by script (e51 is at 268,103 399x39 in the plan and at 268,103 400x39 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "3" (p5) at 109,94, 8x15px
- text "Reminders" (p6) at 145,93, 72x17px
- text "2" (p7) at 230,94, 7x15px
- text "All items" (p8) at 272,93, 57x17px
- text "14" (p9) at 341,94, 13x15px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

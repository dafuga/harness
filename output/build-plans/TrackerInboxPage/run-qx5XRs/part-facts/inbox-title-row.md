Contract rows, fixed by the build before you started (design element, kind, example value):
- e46 text "Needs you"
- e47 text "Live"

Look not read by script: this part's crop moved, so its look was not read by script (e45 is at 268,28 1136x34 in the plan and at 268,27 1136x35 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Live" (p3) at 337,33, 26x16px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

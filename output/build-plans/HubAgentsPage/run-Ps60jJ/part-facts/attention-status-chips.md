Contract rows, fixed by the build before you started (design element, kind, example value):
- e51 text "Laptop overloaded"
- e55 text "3 need you"
- e57 text "2 reminders due"
- e61 text "1 login needed"

Look not read by script: this part's crop moved, so its look was not read by script (e50 is at 849,14 559x34 in the plan and at 851,14 557x34 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.
It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):
- text "Laptop overloaded" (e51)
- text "3 need you" (e55)
- text "2 reminders due" (e57)
- text "1 login needed" (e61)
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Contract rows, fixed by the build before you started (design element, kind, example value):
- none

Look, read from the approved design by script and judged by the shared tester:
- icon (e68): <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>; 16x16px; colour var(--hx-color-chip-grey-text) = #33414f; on a tile (e67) of 30x30px, border 1px solid rgb(51,65,79), radius pill
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any line width: another icon, or none, fails. An icon listed with a size is drawn at that size (within 3px or 20 percent). An icon listed with a colour is drawn in that colour, and another colour fails: set its token on the icon itself, for currentColor in the markup takes the colour of the text around it. An icon listed on a tile sits alone in a box painted as told, with nothing else in that box. A background given as var(--token) is painted with that token and no other.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- icon: var(--hx-color-chip-grey-text) = #33414f
- border: var(--hx-color-chip-grey-text) = #33414f

Build the section HubMembersContent ("Content") in packages/hub/src/components/planning-collaboration/HubMembersContent.svelte for the approved HubMembersPage design.

What it shows: Compose the approved Members main content bounded by e40. Reuse PageHeader and pass the existing Invite action to its actions slot, then reuse HubMembersPeopleList for the card. The containing page provides its shared Sidebar; no sidebar or top bar belongs in this content part. Use the approved mobile block heading, action and card spacing as well as desktop. Accept project title, People and scope labels, scope href, ownership, member rows and an optional invite action callback. A member has name, display detail, role and optional invite with status pending and invitedAt. Render Pending only for that state via the verified Members row. Export plain fixture data reproducing all three approved rows, use real routes for actual members, preserve empty and error states, keep the invite action hidden from non-owners, and do not fetch or fabricate data inside this component.

Plan decision: new

Design crop: output/build-plans/HubMembersPage/run-yksjqL/content.png
This path is relative to your task's working folder, where the file is committed: open it there. Everything this task needs is inside that folder; never search the disk outside it (no find or ls on /, the home folder or other checkouts).

Desktop target: designs/hub-members-page/Desktop.html (output/build-plans/HubMembersPage/run-yksjqL/artboard-0.png).

Phone target: designs/hub-members-page/Phone.html is its own layout (output/build-plans/HubMembersPage/run-yksjqL/artboard-1.png); at widths up to 600px follow it instead of stacking the desktop layout.

Composes: Import each of these files and render it where the design draws it; do not draw one again inline.
- HubMembersInviteSomeoneButton: packages/hub/src/components/planning-collaboration/HubMembersInviteSomeoneButton.svelte
  Props: its script as built:
    import PrimaryActionButton from '../shared-primitives/PrimaryActionButton.svelte';
    
    	let {
    		label,
    		onActivate,
    		ariaHaspopup
    	}: {
    		label: string;
    		onActivate?: (event: MouseEvent) => void;
    		ariaHaspopup?: 'dialog';
    	} = $props();
- HubMembersPeopleList: packages/hub/src/components/planning-collaboration/HubMembersPeopleList.svelte
  Props: its script as built:
    import SectionHeading from '../shared-primitives/SectionHeading.svelte';
    	import ProjectFilter from '../shared-primitives/ProjectFilter.svelte';
    	import HubMembersMemberRow from './HubMembersMemberRow.svelte';
    
    	let {
    		heading,
    		scopeHref,
    		scopeLabel,
    		members
    	}: {
    		heading: string;
    		scopeHref: string;
    		scopeLabel: string;
    		members: { name: string; detail: string; role: string; status?: string }[];
    	} = $props();

Props: the plan lists page data by element, not by part, so nothing the crop shows is fixed content. Every text, label, count, date, name and on/off state in it is example data: take each as a typed prop through $props(), without a default, so the part that composes this one passes the real value. Take repeated rows as one array prop.

Start from the scaffold: packages/hub/src/components/planning-collaboration/HubMembersContent.svelte already holds this project's component scaffold (the Harness component template, tier organism) and packages/hub/test/components/planning-collaboration/hub-members-content.test.ts a starting test. Edit both files, never start a new one: replace the scaffold's placeholder prop and markup with the design's, and the starting test's one assertion with yours. Keep the scaffold's first two lines (@harness-tier and @harness-atoms) exactly as they are, and its shape: one script that reads typed props through $props(), then the markup, then one scoped <style> for your CSS. Write every native element as its atom call, as the scaffold does: the HTML tag with the hx- prefix (<hx-div>, <hx-span>, <hx-button>, <hx-a>, <hx-ul>, <hx-li>), an input by its type (<hx-input-checkbox>, <hx-input-text>), <svg> as <hx-svg> and an element inside it as <hx-svg-path>, <hx-svg-circle> or <hx-svg-rect>; attributes, classes, events and bindings stay the same. The build's shared tester refuses a part whose first two lines are gone or that writes a native tag without the prefix.

Build from this contract, the design crop and the scaffold only: do not open, copy or adapt other implementation files, except to import a reusable component listed below. Import the parts it composes by relative path and pass each the props listed for it above.

Reusable components the project already has are listed in output/build-plans/HubMembersPage/run-yksjqL/reuse.md: read it before you draw a control, chip, card, table or dialog yourself; where the design shows what one of them draws, import it and render it instead of drawing it again; never copy its markup.

Contract rows, fixed by the build before you started (design element, kind, example value):
- e42 text "Members of Harness"
- e43 text "Invite someone"
- e43 button "Invite someone"
- e48 text "People"
- e49 text "All projects"
- e59 text "Daniel Fugere"
- e60 text "Signed in with Google"
- e61 text "Owner"
- e69 text "Maya Chen"
- e70 text "Joined 12 Nov"
- e71 text "Maintainer"
- e79 text "Luis Ortega"
- e80 text "Pending"
- e81 text "Invited 2 days ago"
- e82 text "Viewer"

After your turn the build's shared tester renders this part in a real browser and judges every row. A text row must be visible to a person: laid out with a real size, not clipped away (overflow, clip-path, the 1px visually-hidden pattern), not display:none or visibility:hidden, not transparent. A control row must be reachable by its role and accessible name. Your own test must pass too, but only the shared tester lets the part pass; the rows and the tester cannot be changed.

Example props: export the props that reproduce the design crop from packages/hub/src/components/planning-collaboration/HubMembersContent.svelte itself, as plain data: <script module lang="ts">export const example = { ... };</script>. The tester renders the part with them and looks for every row. Then it replaces every text and number in them with a marker and renders again: every marker must be visible and no row may remain, so nothing a row shows may be fixed content or stop at a part this one composes.

Look, read from the approved design by script and judged by the shared tester:
- text "Invite someone" (e43): background var(--hx-color-primary-fill)
- button "Invite someone" (e43): background var(--hx-color-primary-fill), filled yellow (hue 44)
- one box (e46) around the 12 rows from text "People" (e48) to text "Viewer" (e82)
- icon beside "Invite someone Invite someone" (e44): <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>
- icon beside "All projects All projects" (e50): <svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
- icon beside "Daniel Fugere Signed in with Google Owner" (e54) and 2 more like it: <svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>
- 28px text: "Members of Harness"
- 17px text: "People"
- 15px text: "Daniel Fugere", "Maya Chen", "Luis Ortega"
- 14px text: "Invite someone", "All projects"
- 13px text: "Signed in with Google", "Owner", "Joined 12 Nov", "Maintainer", "Invited 2 days ago", "Viewer"
- 12px text: "Pending"
- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box); a text the design draws on one line is not wrapped (white-space: nowrap where it must)
The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the theme token the Colours list of this part names for it: a colour word is no token. Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.

Style, read from the approved design by script and judged by the shared tester:
- text "Pending" (e80): 64x19px, background rgb(253,243,228), radius pill, padding 2px 8px 2px 8px, text rgb(110,76,18) 12px bold
- text "Owner" (e61): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px bold
- text "Maintainer" (e71): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px bold
- text "Viewer" (e82): 112x26px, background rgb(228,232,237), radius pill, padding 5px 12px 5px 12px, text rgb(59,70,80) 13px bold
- text "Invite someone" (e43): 158x40px, background rgb(243,195,59), radius 8px, padding 0px 16px 0px 16px, text rgb(13,26,38) 14px bold
- text "People" (e48): text rgb(13,26,38) 17px bold
- text "Maya Chen" (e69): text rgb(13,26,38) 15px bold
- text "Luis Ortega" (e79): text rgb(13,26,38) 15px bold
- text "All projects" (e49): text rgb(27,90,153) 14px regular
- text "Daniel Fugere" (e59): text rgb(13,26,38) 15px bold
- and 4 more elements, judged the same way
The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, bold (600 or more) against regular, a painted box within 2px or 4 percent of its size. Use the --hx-* design token specified for each colour; never write a literal colour.

Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:
- text: var(--hx-color-text) = #0d1a26
- background: var(--hx-color-primary-fill) = #f3c33b
- text: var(--hx-color-info-ink) = #1b5a99
- text: var(--hx-color-text-muted) = #56606a
- background: var(--hx-color-surface-raised) = #e4e8ed
- text: var(--hx-color-text-supporting) = #3b4650
- background: var(--hx-color-warning-soft) = #fdf3e4 (board #fef5e8)
- text: var(--hx-color-warning-ink) = #6e4c12

Phone, read from the approved phone artboard by script and judged by the shared tester at 390x620: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):
- text "Members of Harness" (p1) at 16,21, 195x23px
- text "Invite someone" (p2) at 56,71, 111x18px
- text "People" (p3) at 33,153, 53x18px
- text "All projects" (p4) at 281,153, 76x17px
- text "Daniel Fugere" (p5) at 85,206, 100x18px
- text "Signed in with Google" (p6) at 85,228, 132x16px
- text "Owner" (p7) at 315,217, 42x16px
- text "Maya Chen" (p8) at 85,279, 81x18px
- text "Joined 12 Nov" (p9) at 85,301, 85x16px
- text "Maintainer" (p10) at 290,290, 67x16px
- text "Luis Ortega" (p11) at 85,351, 85x18px
- text "Pending" (p12) at 187,352, 48x15px
- text "Invited 2 days ago" (p13) at 85,374, 110x16px
- text "Viewer" (p14) at 314,362, 43x16px
- button "Invite someone" (p2) at 16,58, 167x44px
- button "All projects" (p4) at 273,140, 92x44px
At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.

Write packages/hub/test/components/planning-collaboration/hub-members-content.test.ts: render it with svelte/server with two different sets of props and assert the visible text of each.

Use the shared --hx-* tokens; no literal colours.

Write only packages/hub/src/components/planning-collaboration/HubMembersContent.svelte and packages/hub/test/components/planning-collaboration/hub-members-content.test.ts; the task refuses any other file.
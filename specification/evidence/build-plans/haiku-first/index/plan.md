# HubListsPage

Command `harness plan page HubListsPage`. [Verbatim output](plan.txt) · [Full receipt](run.json).

| Step | Attempt | Model | Minutes | USD | Exact inputs and result |
| --- | --- | --- | --- | --- | --- |
| data | 1 | claude-haiku-5-5 high | 0.585 | 0.003873 | [Receipt](step-data-1.json) |
| main | 1 | claude-haiku-5-5 high | 0.354 | 0.002451 | [Receipt](step-main-1.json) |
| shared | 1 | claude-haiku-5-5 high | 0.760 | 0.005389 | [Receipt](step-shared-1.json) |

## Main page components

| Name | What it does | Used by | Image |
| --- | --- | --- | --- |
| HubListsPage | The complete approved page. | — | [View](artboard-0.png) |
| Page header | Top-left of the main area: the 'Lists' page title with the Work / Personal / Both segmented category switch beside it. | HubListsPage | [View](main-0.png) |
| Attention chips | Row of three status chips at the top right of the main area: 'Laptop overheated' (device alert), '4 need you' (items needing the person) and '3 reminders due'. | HubListsPage | [View](main-1.png) |
| Summary line | Single line of text under the page header giving totals for the selected category, e.g. '9 lists · 4 on Home · 55 items left'. | HubListsPage | [View](main-2.png) |
| New list button | 'New list' action at the right end of the summary row. | HubListsPage | [View](main-3.png) |
| Card grid | Three-column grid of list cards (nine in this view). Each card shows a list title, a deadline or 'All done' badge in its header, a category tag and optional 'On Home' tag, a progress bar with an 'x of y done' label, a footer activity or finished-date note, and a chevron at its right edge. | HubListsPage | [View](main-4.png) |

## Shared components

| Name | What it does | Used by | Design library match | Image |
| --- | --- | --- | --- | --- |
| Segmented control | Three-option segmented switch (Work / Personal / Both) with a briefcase icon on Work, a person icon on Personal, and Both selected by default. It sits beside the 'Lists' title. | Page header | new · — | [View](shared-0.png) |
| Status chip | Rounded pill chip with a leading icon or dot and a label. Three instances: 'Laptop overheated' (device alert, monitor icon), '4 need you' (red dot) and '3 reminders due' (bell icon). Shown with a different tint for each state. | Attention chips | new · — | [View](shared-1.png) |
| Add action button | Outlined button with a plus icon and a bold 'New list' label, used as the page's create action. | New list button | new · — | [View](shared-2.png) |
| List card | Card showing one list: title as heading, deadline or 'All done' badge in the header, category and On Home tags, progress bar with 'x of y done' label, footer activity line, and a chevron at the right edge. Repeated in a grid. | Card grid | reuse · List card | [View](shared-3.png) |
| Tag | Small rounded label inside a card that repeats the list category (Work or Personal) and, on lists placed on Home, an 'On Home' tag. | List card | new · — | [View](shared-4.png) |
| Status badge | Small badge in the card header showing a deadline (e.g. 'Today 18:00', 'Sat 5 Dec', 'Due now') or 'All done' when every item is finished. Absent when a list has no deadline. | List card | new · — | [View](shared-5.png) |
| Progress meter | Thin horizontal progress bar with an 'x of y done' label beneath it, showing completed items against the total for a list. | List card | new · — | [View](shared-6.png) |
| Chevron button | Right-chevron icon at the right edge of a card, indicating the card opens its list. | List card | new · — | [View](shared-7.png) |

## Non-visual modules

| Name | What it does | Used by | Status |
| --- | --- | --- | --- |
| List title | Each list has a name. The name is the heading of its card, and the cards are the main unit the page presents. Visible on every card. | List card heading | Implied by design |
| List category | Each list belongs to either Work or Personal. The page groups lists by this category through the Work / Personal / Both switch, and each card repeats the category as a tag. | Work / Personal / Both segmented control, Category tag on each card | Implied by design |
| Home placement | Each list is either placed on Home or not. Cards on Home show an 'On Home' tag, and cards not on Home (for example Birch beta feedback in the Work view) do not. The page counts how many lists are on Home. | 'On Home' tag on each card, On-Home count in the summary line | Implied by design |
| Item progress | Each list has a total number of items and a number of completed items. Cards show this as a progress bar and an 'x of y done' label, so people can see how far each list has got. | Progress bar on each card, 'x of y done' label on each card | Implied by design |
| Summary totals for the current view | The page shows aggregate figures for whichever category is selected: number of lists, number of lists on Home, and number of items still left across those lists. The figures change when the category switch changes. | Summary line under the page header | Implied by design |
| Optional deadline | A list may carry a deadline, shown as a badge in the card header with a date or time (for example 'Today 18:00', 'Sat 5 Dec') or a state such as 'Due now'. Lists without a deadline show no badge, so the deadline is optional. | Deadline badge in each card header | Implied by design |
| Completion state | When every item in a list is done, the list is shown as finished: the card header shows an 'All done' badge, the progress label says all items are done, and the footer records when it was finished. | 'All done' badge on the card header, Progress label on the card, Finished-date note in the card footer | Implied by design |
| Latest activity note | Each list carries a short record of its most recent change: who made it and what they did with a count and time window (for example 'Atlas ticked 2 today', 'Birch added 3 this week', '7 new items from family'), or simply when it last changed ('Changed today 09:12'). The actor can be a family member or a named agent. | Footer line on each card | Implied by design |
| Attention counts and device alert in the page header | The page header shows what needs the person's attention right now: a count of items that need them ('4 need you'), a count of reminders due ('3 reminders due'), and a device status alert ('Laptop overheated'). These are visible on the wide layout and are what the header chips summarise. | Status chips in the page header (wide layout) | Implied by design |
| Category switch behaviour | The Work / Personal / Both switch filters the cards shown. 'Both' is selected by default. Changing the selection changes which cards appear and recalculates the summary line. | Work / Personal / Both segmented control, Card grid, Summary line | Implied by design |
| Create a new list | A 'New list' action lets the person add a list from this page. It is visible at the top right of the wide layout and below the summary on the narrow layout. | 'New list' button in the page header (wide layout), 'New list' button below the summary (narrow layout) | Implied by design |
| Open a list | Each list can be opened from its card, shown by the chevron at the card's right edge. Opening a list needs each list to have a unique identity the page can navigate to. | Chevron on each list card | Implied by design |
| Scrollable, responsive card collection | Cards appear in a multi-column grid on the wide layout and a single column on the narrow layout. The narrow layout shows only some of the lists (5 of 9 in the mock-up), so the collection must scroll to reach the rest. | Card grid on the wide layout, Single-column card list on the narrow layout | Implied by design |

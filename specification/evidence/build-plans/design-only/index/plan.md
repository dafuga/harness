# HubListsPage

[Verbatim CLI output](plan.txt) · [Generation receipt](run.json)

## Main page components

| Name | What it does | Used by | Image |
| --- | --- | --- | --- |
| HubListsPage | The complete approved page. | — | [View](artboard-0.png) |
| Page header | Lists title with the Work, Personal and Both segmented filter on the left, and the status chips (Laptop overloaded, 4 need you, 3 reminders due) on the right. | HubListsPage | [View](main-0.png) |
| Summary line and New list | Summary counts of lists, how many are on Home and items left, with the New list button at the right. | HubListsPage | [View](main-1.png) |
| List cards grid | Grid of list cards in three columns. Each card has a title, a date or urgency badge, a chevron, a progress bar with done count, Work or Personal and On Home tags, and an activity note. | HubListsPage | [View](main-2.png) |

## Shared components

| Name | What it does | Used by | Design library match | Image |
| --- | --- | --- | --- | --- |
| Scope filter | Segmented control with Work, Personal and Both options with icons; Both is highlighted as the current choice. | Page header | Proposed design | [View](shared-0.png) |
| Status chips | Three pill chips at the right: Laptop overloaded with a monitor icon, 4 need you with a red dot, and 3 reminders due with a bell icon. | Page header | Proposed design | [View](shared-1.png) |
| Summary line | Text line stating 9 lists, 4 on Home and 55 items left. | Summary line and New list | Proposed design | [View](shared-2.png) |
| New list button | Outlined button with a plus icon and the label New list. | Summary line and New list | Proposed design | [View](shared-3.png) |
| List card | Card with a title, date or urgency badge, chevron, progress bar with done count, Work or Personal and On Home tags, and an activity note. The grid shows nine of these cards. | List cards grid | List card | [View](shared-4.png) |

## Non-visual modules

| Name | What it does | Used by | Status |
| --- | --- | --- | --- |
| Lists | A collection of user-owned checklists. Each list has a title and is shown as a card. The page needs the full set of lists so the user can scan them, open one, and see how many exist. Lists appear in a mixed order (due or active ones first, finished ones later), implying an ordering such as by urgency or recent activity. | List card grid/stack, Page summary line, Lists page title | Implied by design |
| List title | The name of each list, e.g. Groceries, Atlas release checklist, Cedar cleanup. It is needed so the user can recognize and distinguish lists. | List card heading | Implied by design |
| Progress (done count and total) | For each list, how many items are done out of the total (e.g. 7 of 9 done, 2 of 14 done, All 9 done). It shows how far along a list is at a glance. The count text and the filled bar must stay consistent, and the total includes all items on the list. | List card progress bar, List card 'N of M done' label | Implied by design |
| Completion state | Whether a list is fully done. A completed list shows 'All N done' and a distinct 'All done' badge with a full bar. This lets the user tell finished lists from in-progress ones. | 'All done' badge, Full progress bar, Cedar cleanup card | Implied by design |
| List date/urgency status | An optional due or timing badge on some lists: a fixed date (Sat 5 Dec, Fri 8 Jan), a time today (Today 18:00), or 'Due now'. Not every list has one, so lists may have no deadline. It tells the user what is time-sensitive. Its wording is relative to today (Today, Due now), so it must be computed from the current date and time. Urgent states look different from plain dates. | Date/urgency badge on list cards | Implied by design |
| List category (Work or Personal) | Each list belongs to Work or Personal and is labelled with a tag. The Work, Personal and Both filter depends on this. Every list needs exactly one category. | Work/Personal tag on card, Work / Personal / Both filter | Implied by design |
| Home-visibility flag ('On Home') | Whether a list is pinned or shown on the Home screen. Some lists carry the 'On Home' tag and others don't. The summary counts how many are on Home. The user needs to know which lists surface on Home. The pictures don't show whether the user can change it here. | 'On Home' tag on card, Summary line '4 on Home' | Implied by design |
| Latest activity note | A short line about the most recent change to a list, with who or what made it and when: 'Atlas ticked 2 today', 'Changed today 09:12', 'Chores added 1', 'Changed Sun 29 Nov', 'Finished Mon 30 Nov', 'Birch added 3 this week', '2 new from Family' (with a dot marker). It tells the user what has changed since they last looked. Wording depends on the recency of the change. Some changes come from other people or agents and are marked as new or unread. | Activity line on list card, New-activity dot | Implied by design |
| Scope filter (Work / Personal / Both) | A three-way selector that limits the lists shown. The current choice is highlighted. Work and Personal show only lists in that category, and Both shows all. The selection is kept while the user is on the page, and the default seems to be Both (or the last used choice). The summary counts and the list change with the choice. | Work/Personal/Both segmented control, List card grid/stack, Summary line | Implied by design |
| Summary counts | A line stating how many lists are shown, how many of them are on Home, and how many items are left: '9 lists · 4 on Home · 55 items left' (Both), '4 lists · 2 on Home · 15 items left' (Work). Items left is the total of not-done items over the lists in the current filter. Counts must follow the filter. They help the user judge workload. | Summary line under the title | Implied by design |
| New list action | A way to start creating a new list. The page needs a clear entry point to the list creation flow. The creation form itself is outside this step. | 'New list' button | Implied by design |
| Open list navigation | Each card is tappable and opens the detail view for that list, shown by the chevron. The page needs to know which list was chosen so it can go to it. | List card, Chevron on card | Implied by design |
| Attention indicators (status chips) | Page-level chips showing counts that need attention: an alert ('Laptop overloaded'), '4 need you', and '3 reminders due'. They are shown at the top of the page, apart from the lists, and are the same on all sizes (collapsed to icons with counts on mobile). They need live counts of items needing the user and due reminders, and a short system alert. The pictures don't show what happens when they are tapped. | Top-right status chips, Mobile header icons with count badges | Implied by design |
| Loading, empty and filtered-empty states | Not shown in the pictures. A filter such as Work could leave no lists. The pictures don't support specific wording, so it is only noted that the page must cope with changing results. | List card grid/stack | Implied by design |
| Responsive layout | The same lists are shown at three sizes: three columns on wide desktop, a narrower grid with fewer columns on tablet, and a single column on mobile. Information is the same, but on mobile the card tags and chips are more compact and the page-level chips become icons. The filter and the New list button stay available on every size, and the mobile summary sits with the filter and button. | List card grid/stack, Status chips, Filter and New list controls | Implied by design |

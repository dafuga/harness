# HubListsPage design comparison

| Design scope | Found | Missed | Extra | Library decision agrees |
| --- | --- | --- | --- | --- |
| Data needs | 6 | 0 | 5 | — |
| main | 2 | 0 | 1 | — |
| shared | 2 | 5 | 3 | 2/2 |
| All visual parts | 5 | 5 | 4 | — |
| Direct uses | 4 | 5 | 4 | — |

The main-step counts exclude the full-page row supplied by the renderer. Names and documented design correspondences identify parts. A data field can serve more than one need. Library agreement requires the same reuse decision and the named library component when one is specified. The denominator includes matched parts with a reference decision.

Named library reuse found: 1/1. Generated extras are measured against the desktop reference; some may be appropriate for the other supplied artboards.

## Parts and picture overlap

| Reference | Generated | Placement | Library decision (ref → gen) | Crop IoU | Match evidence |
| --- | --- | --- | --- | --- | --- |
| Lists index page | HubListsPage | main → main | — → — | 0.787 | Both denote the complete list overview. The generated root picture includes application chrome. |
| Lists summary | Summary line and New list | main → main | — → — | 0.868 | Both group the aggregate counts and the New list action. |
| List grid | List cards grid | main → main | — → — | 0.978 | Both place the list cards in reading order across three columns. |
| List card | List card | shared → shared | reuse · List card → reuse · List card | 0.938 | Same design label |
| New list button | New list button | shared → shared | no library match → no library match | 0.982 | Same design label |
| Area tag | — | shared | no library match | — | Missed |
| Card frame | — | shared | no library match | — | Missed |
| Section heading | — | shared | no library match | — | Missed |
| Progress bar | — | shared | no library match | — | Missed |
| Status chip | — | shared | no library match | — | Missed |
| — | Page header | main | — | — | Extra |
| — | Scope filter | shared | no library match | — | Extra |
| — | Status chips | shared | no library match | — | Extra |
| — | Summary line | shared | no library match | — | Extra |

Mean crop IoU 0.911 over 5 of 10 reference parts. Geometry is comparable only on the same artboard and blob.

## Data needs

| Reference need | Generated need | Description | Match evidence |
| --- | --- | --- | --- |
| Lists and their scope | Lists | A collection of user-owned checklists. Each list has a title and is shown as a card. The page needs the full set of lists so the user can scan them, open one, and see how many exist. Lists appear in a mixed order (due or active ones first, finished ones later), implying an ordering such as by urgency or recent activity. | The named collection supplies the overview cards. |
| Lists and their scope | List title | The name of each list, e.g. Groceries, Atlas release checklist, Cedar cleanup. It is needed so the user can recognize and distinguish lists. | The title identifies the list shown on each card. |
| Lists and their scope | List category (Work or Personal) | Each list belongs to Work or Personal and is labelled with a tag. The Work, Personal and Both filter depends on this. Every list needs exactly one category. | The category identifies each list’s displayed area. |
| Lists and their scope | Scope filter (Work / Personal / Both) | A three-way selector that limits the lists shown. The current choice is highlighted. Work and Personal show only lists in that category, and Both shows all. The selection is kept while the user is on the page, and the default seems to be Both (or the last used choice). The summary counts and the list change with the choice. | The selected scope determines which lists appear. |
| Per-list progress | Progress (done count and total) | For each list, how many items are done out of the total (e.g. 7 of 9 done, 2 of 14 done, All 9 done). It shows how far along a list is at a glance. The count text and the filled bar must stay consistent, and the total includes all items on the list. | Done and total counts drive each card’s meter. |
| Per-list progress | Completion state | Whether a list is fully done. A completed list shows 'All N done' and a distinct 'All done' badge with a full bar. This lets the user tell finished lists from in-progress ones. | The fully completed state supplies the full meter and All done label. |
| Due dates and urgency | List date/urgency status | An optional due or timing badge on some lists: a fixed date (Sat 5 Dec, Fri 8 Jan), a time today (Today 18:00), or 'Due now'. Not every list has one, so lists may have no deadline. It tells the user what is time-sensitive. Its wording is relative to today (Today, Due now), so it must be computed from the current date and time. Urgent states look different from plain dates. | The card shows a calendar date, a time today, or Due now. |
| Home visibility | Home-visibility flag ('On Home') | Whether a list is pinned or shown on the Home screen. Some lists carry the 'On Home' tag and others don't. The summary counts how many are on Home. The user needs to know which lists surface on Home. The pictures don't show whether the user can change it here. | The flag selects cards with the On Home tag. |
| Recent list activity | Latest activity note | A short line about the most recent change to a list, with who or what made it and when: 'Atlas ticked 2 today', 'Changed today 09:12', 'Chores added 1', 'Changed Sun 29 Nov', 'Finished Mon 30 Nov', 'Birch added 3 this week', '2 new from Family' (with a dot marker). It tells the user what has changed since they last looked. Wording depends on the recency of the change. Some changes come from other people or agents and are marked as new or unread. | The activity line identifies the actor, change and time. |
| Overview totals | Summary counts | A line stating how many lists are shown, how many of them are on Home, and how many items are left: '9 lists · 4 on Home · 55 items left' (Both), '4 lists · 2 on Home · 15 items left' (Work). Items left is the total of not-done items over the lists in the current filter. Counts must follow the filter. They help the user judge workload. | The scoped aggregate includes lists, lists on Home and items left. |
| — | New list action | A way to start creating a new list. The page needs a clear entry point to the list creation flow. The creation form itself is outside this step. | Extra |
| — | Open list navigation | Each card is tappable and opens the detail view for that list, shown by the chevron. The page needs to know which list was chosen so it can go to it. | Extra |
| — | Attention indicators (status chips) | Page-level chips showing counts that need attention: an alert ('Laptop overloaded'), '4 need you', and '3 reminders due'. They are shown at the top of the page, apart from the lists, and are the same on all sizes (collapsed to icons with counts on mobile). They need live counts of items needing the user and due reminders, and a short system alert. The pictures don't show what happens when they are tapped. | Extra |
| — | Loading, empty and filtered-empty states | Not shown in the pictures. A filter such as Work could leave no lists. The pictures don't support specific wording, so it is only noted that the page must cope with changing results. | Extra |
| — | Responsive layout | The same lists are shown at three sizes: three columns on wide desktop, a narrower grid with fewer columns on tablet, and a single column on mobile. Information is the same, but on mobile the card tags and chips are more compact and the page-level chips become icons. The filter and the New list button stay available on every size, and the mobile summary sits with the filter and button. | Extra |

## Direct uses

| Result | Caller → part |
| --- | --- |
| Missed | List card → Card frame |
| Missed | List card → Section heading |
| Missed | List card → Progress bar |
| Missed | List card → Area tag |
| Missed | List card → Status chip |
| Extra | Lists index page → [extra] Page header |
| Extra | [extra] Page header → [extra] Scope filter |
| Extra | [extra] Page header → [extra] Status chips |
| Extra | Lists summary → [extra] Summary line |

## Model receipts

| Step | Attempt | Model | Effort | Minutes | USD |
| --- | --- | --- | --- | ---: | ---: |
| data | 1 | claude-sonnet-5-5 | medium | 0.292 | 0.023808 |
| main | 1 | claude-sonnet-5-5 | medium | 0.057 | 0.011432 |
| shared | 1 | claude-sonnet-5-5 | medium | 0.085 | 0.014638 |

Design library supplied to this run: List card, List items, Agent-kept rows, Refresh states and the live card on the Lists page, Live list on Home, on Scheduled and as a session card. The renderer supplies the full-page row.

Reference SHA-256: fedc339f99537c6138004213a26441e6e701271f5b7d396a012243026f9c5630

Generated SHA-256: c7f1ed4fc54c507a59b33bfe58acce03a3fa1460c3a51b2138abe6cfc2a9a040

Correspondences: 12dbd344d98d5ca0460f584f524a579efe71318e862f1860d5ef72355e109caf

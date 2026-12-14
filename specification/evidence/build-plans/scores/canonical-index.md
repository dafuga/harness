# HubListsPage design comparison

| Design scope | Found | Missed | Extra | Library decision agrees |
| --- | --- | --- | --- | --- |
| Data needs | 6 | 0 | 4 | — |
| main | 2 | 0 | 1 | — |
| shared | 3 | 4 | 8 | 3/3 |
| All visual parts | 6 | 4 | 9 | — |
| Direct uses | 4 | 5 | 10 | — |

The main-step counts exclude the full-page row supplied by the renderer. Names and documented design correspondences identify parts. A data field can serve more than one need. Library agreement requires the same reuse decision and the named library component when one is specified. The denominator includes matched parts with a reference decision.

Named library reuse found: 1/1. Generated extras are measured against the desktop reference; some may be appropriate for the other supplied artboards.

## Parts and picture overlap

| Reference | Generated | Placement | Library decision (ref → gen) | Crop IoU | Match evidence |
| --- | --- | --- | --- | --- | --- |
| Lists index page | HubListsPage | main → main | — → — | 0.787 | The complete overview with a card grid. |
| Lists summary | Summary line | main → main | — → — | 0.095 | Summarizes totals in the action row. The New list control is not a separate generated part. |
| List grid | List cards grid | main → main | — → — | 0.983 | The main grid arranges the cards in reading order. |
| Progress bar | List progress bar | shared → shared | no library match → no library match | 0.627 | Encodes the fraction of completed list items on each card. |
| Status chip | List status badge | shared → shared | no library match → no library match | 0.186 | Shows due date, urgency or completion within the card. |
| List card | List card | shared → shared | reuse · List card → reuse · List card | 0.903 | Same design label |
| Area tag | — | shared | no library match | — | Missed |
| Card frame | — | shared | no library match | — | Missed |
| Section heading | — | shared | no library match | — | Missed |
| New list button | — | shared | no library match | — | Missed |
| — | Page header controls | main | — | — | Extra |
| — | Page title | shared | no library match | — | Extra |
| — | Scope filter | shared | no library match | — | Extra |
| — | Scope filter option | shared | no library match | — | Extra |
| — | Attention status chips | shared | no library match | — | Extra |
| — | Attention status chip | shared | no library match | — | Extra |
| — | Page summary line | shared | no library match | — | Extra |
| — | List cards grid layout | shared | no library match | — | Extra |
| — | Card footer tags and activity note | shared | no library match | — | Extra |

Mean crop IoU 0.597 over 6 of 10 reference parts. Geometry is comparable only on the same artboard and blob.

## Data needs

| Reference need | Generated need | Description | Match evidence |
| --- | --- | --- | --- |
| Lists and their scope | List | A named checklist shown as a card. Each list has a title (Groceries, Atlas release checklist, Delta invoice checklist, Packing for the January visit, Home repairs, Birch beta feedback, Cedar cleanup, Gift ideas, Books to read). The page needs a collection of lists so people can scan all their checklists and open one. The whole card has a chevron, so it implies opening the list's detail. | Supplies the named checklists. |
| Lists and their scope | List scope (Work / Personal) | Each list belongs to either Work or Personal, shown as a tag on the card. It is needed so the Work / Personal / Both filter can narrow the lists, and so people can see at a glance which kind each list is. The filter is visible in all three sizes. | Defines the card area. |
| Lists and their scope | Scope filter selection | The user's current choice of Work, Personal or Both. The choice highlights one option and changes which lists appear and what the summary counts. The desktop view shows Both with all 9 lists, while the tablet view shows Work with only 4. The page needs to remember the current choice while the user is on it. | Selects which area to show. |
| Overview totals | Scope filter selection | The user's current choice of Work, Personal or Both. The choice highlights one option and changes which lists appear and what the summary counts. The desktop view shows Both with all 9 lists, while the tablet view shows Work with only 4. The page needs to remember the current choice while the user is on it. | Defines the count of lists in the displayed scope. |
| Home visibility | Home link (On Home) | A marker on a list that says it is shown on Home. Some lists have it (Groceries, Atlas, Delta, Packing) and others don't (Home repairs, Birch, Gift ideas, Books to read). It tells the user which lists are surfaced on the Home screen. The summary also counts how many lists are on Home (4 on Home). | Stores whether a list is displayed on Home. |
| Overview totals | Home link (On Home) | A marker on a list that says it is shown on Home. Some lists have it (Groceries, Atlas, Delta, Packing) and others don't (Home repairs, Birch, Gift ideas, Books to read). It tells the user which lists are surfaced on the Home screen. The summary also counts how many lists are on Home (4 on Home). | Counts lists displayed on Home. |
| Overview totals | Items left total | A page-wide count of items still open across the lists in view, shown in the summary as '55 items left' for Both, '15 items left' for Work. It depends on the current scope filter. It gives a quick sense of remaining work. | Aggregates outstanding items in the active scope. |
| Per-list progress | List progress (done count and total) | How many items are done out of the total, such as 5 of 12 done or 7 of 9 done. This is shown as text and as a filled progress bar. It lets people see how complete each list is without opening it. The total also feeds the page-wide item count. A fully done list shows All 9 done with a full bar. | Supplies the meter numerator and denominator. |
| Due dates and urgency | List deadline or status badge | An optional badge that shows a date or urgency on some lists: a date (Sat 5 Dec, Fri 8 Jan), Today 18:00, Due now, or All done. It shows what is time-sensitive or finished. Lists without a due date or status show no badge. The badge's tone changes with urgency or completion: blue for today, amber for due now, green for all done. | Records a date or urgency state. |
| Recent list activity | Latest activity note | A short line of recent change on a list, such as '2 new from Keisha Family', 'Atlas ticked 2 today', 'Changed today 09:12', 'Changed Sun 29 Nov', 'Chores added 1', 'Birch added 3 this week', 'Finished Mon 30 Nov'. It says what changed recently and who or what caused it, so people can tell which lists are active. Some entries have a small marker for new items from someone else. It is shown in the card footer next to the tags. | Describes changes, actors and timing. |
| — | Attention counts in header | Three summary chips at the top of the page: 'Laptop overloaded', '4 need you' and '3 reminders due'. They show things that need the user's attention across the app, not just lists. They are shown on every size (as icon badges with counts on mobile). They are visible alert items and show a count or a short message. They need data on overload state, items needing the user, and due reminders. | Extra |
| — | New list action | A 'New list' button lets the user create a list. It is needed because the page is the home of all lists and there's no other way to add one. It must be available on all sizes. | Extra |
| — | Open list navigation | Behavior where choosing a list card opens that list. The chevron on each card says so. It is needed so the cards lead to the items inside the list. | Extra |
| — | Responsive layout and ordering | Lists are arranged in a three-column grid on desktop, a three-column grid on tablet, and a single stacked column on mobile. The order is consistent across sizes. Lists with nearer deadlines or recent activity appear to come first, and finished lists come later (Cedar cleanup is last in the Work view). The page needs a stable order for lists. The mobile view shows only the first few lists and implies scrolling for the rest. | Extra |

## Direct uses

| Result | Caller → part |
| --- | --- |
| Missed | Lists summary → New list button |
| Missed | List grid → List card |
| Missed | List card → Card frame |
| Missed | List card → Section heading |
| Missed | List card → Area tag |
| Extra | Lists index page → [extra] Page header controls |
| Extra | [extra] Page header controls → [extra] Page title |
| Extra | [extra] Page header controls → [extra] Scope filter |
| Extra | [extra] Page header controls → [extra] Attention status chips |
| Extra | Lists summary → [extra] Page summary line |
| Extra | List grid → [extra] List cards grid layout |
| Extra | [extra] Scope filter → [extra] Scope filter option |
| Extra | [extra] Attention status chips → [extra] Attention status chip |
| Extra | [extra] List cards grid layout → List card |
| Extra | List card → [extra] Card footer tags and activity note |

## Model receipts

| Step | Attempt | Model | Effort | Minutes | USD |
| --- | --- | --- | --- | ---: | ---: |
| data | 1 | claude-sonnet-5-5 | medium | 0.267 | 0.021056 |
| main | 1 | claude-sonnet-5-5 | medium | 0.059 | 0.010780 |
| shared | 1 | claude-sonnet-5-5 | medium | 0.076 | 0.012842 |
| shared | 2 | claude-opus-5-5 | high | 0.321 | 0.059124 |

Design library supplied to this run: List card, List items, Agent-kept rows, Refresh states and the live card on the Lists page, Live list on Home, on Scheduled and as a session card. The renderer supplies the full-page row.

Reference SHA-256: fedc339f99537c6138004213a26441e6e701271f5b7d396a012243026f9c5630

Generated SHA-256: 87cb217e1ecdb28f0708fac00a473b3236ee9a5fb4bbd29c1e6eb80b66544b5a

Correspondences: 28722303e03ad8cd2d73f378dd32d8ebe6963915f7736919ddfda3f3c35baf61

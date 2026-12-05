Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubXFeedPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub XFeed Page | The complete approved page. | — | [View](./artboard-0.png) |
| Feed header | Top bar of the page with the 'X feed' heading (h1) and the row of feed tabs beneath or beside it. Contains the page title and the Feed tab bar control. Not a shared layout component. | HubXFeedPage | [View](./main-0.png) |
| Feed tab bar | Reusable row of five segmented tab buttons (Following, For You, Mentions, Bookmarks, List posts) for switching the feed. Shows the active tab and emits selection changes. Defaults to Following. | HubXFeedPage | [View](./main-1.png) |
| Feed post list section | Main content section with the active tab's heading (h2, currently 'Following') and the stacked list of three feed post cards. | HubXFeedPage | [View](./main-2.png) |
| Feed post card | Reusable post item showing an author link with display name and @-handle, a verification-style icon, and the post body text. Repeated three times in the feed post list. | HubXFeedPage | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Text heading that names a region. In the primary design it appears as the 'X feed' title (72x32) in the feed header and as the 'Following' heading (1096x40) above the post list. | Feed header, Feed post list section | new | — | [View](./shared-0.png) |
| Tab button | Text button in the feed tab group, 80 to 96 px wide and 32 px tall. Each shows one label: Following, For You, Mentions, Bookmarks, or List posts. | Feed tab bar | new | — | [View](./shared-1.png) |
| Post list | List container that holds the repeated post entries under the Following heading. The primary design shows three entries inside a 1096x480 region. | Feed post list section | new | — | [View](./shared-2.png) |
| Post list row | One repeated entry in the post list, one per post. Each shows an author link (name, handle, check icon) and the post text. Each entry is 1096x80 in the primary design. | Post list | new | — | [View](./shared-3.png) |
| Card frame | Box that wraps the content of one post. The inventory gives its size (1096x80) and the content it contains, but not its border or fill styling. | Post summary card | new | — | [View](./shared-4.png) |
| Post summary card | Post card built from the card frame. It holds the author link (name, handle, check icon) and the post body text, and appears once per post. | Post list row | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Feed posts store / API | Requests the X feed posts for the active feed tab, keeps the loaded post list with its loading and error state, and refreshes it when the tab changes. | HubXFeedPage, Feed post list section | NEW | new |
| Feed tab state | Holds which feed tab is active (Following, For You, Mentions, Bookmarks, List posts), defaults to Following, and switches the active tab. | Feed tab bar, Feed posts store / API | NEW | new |
| Post display helper | Pure formatting for each post: author display name, @-prefixed handle, body text, and the link targets for the author and post. | Feed post card | NEW | new |
| Feed tab bar | Reusable row of segmented tab buttons for switching the feed, showing the active tab and emitting selection changes. | HubXFeedPage header | NEW | new |
| Feed post card | Reusable post item showing the author link with name and handle, a verification-style icon, and the post text. | Feed post list section | NEW | new |
| Feed post list section | Page content section with the active tab's heading and the stacked list of feed post cards. | HubXFeedPage main content | NEW | new |

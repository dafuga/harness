---
status: planned
shippedIn: null
unitIds: []
owner: eqgpe28ra9
reviewedAt: null
approvalItem: 2qzfjexghy
designRevision: 9ccabdc96095a336e6f907972d31b7f13e05aefa
designCanvas: hub-needs-you-page
reviewArtboard: designs/hub-needs-you-page/Desktop.html
buildTarget: HubNeedsYouPage
buildKind: page
reuseUnits:
  - hub.component.shared-primitives-sidebar
---

# HubNeedsYouPage approved Board design correction

Show project lanes with Needs You cards and their Answer actions. Preserve the blocked phone state in the approved canvas and verify it through the resulting route.

Render the approved page content in the shared Hub Sidebar and reuse the existing mobile navigation shell where it applies. Omit the obsolete global top bar.

## Approved artboards

| File | Role | Git blob |
| --- | --- | --- |
| Desktop.html | Project lanes and Answer actions | 18936b7c9223835f222bd942af0b154d4247fed6 |
| Phone.html | Project lanes at phone width | e08ba83ec7ea5076f66b9ebcf3bb95392b5bb74a |
| PhoneBlocked.html | Blocked phone lane | a190dfcc6a49881308a32818427500e2c10b4cb4 |

## Acceptance criteria

- The page plan uses the approved Board or Lanes artboards pinned above.
- The implementation reuses the shared Sidebar and preserves the intended desktop and phone states.
- Standard component and route tests pass, with original desktop and phone captures inspected against the approved design.

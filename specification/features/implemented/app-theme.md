---
status: implemented
shippedIn: null
unitIds: [reports.function.app-theme, reports.component.appearance-settings]
owner: null
reviewedAt: null
---

# App theme: dark by default, light on request

Harness Hub on the web, the Mac app and the iPhone app starts dark. Settings has a switch to the
light theme, which applies at once to every page.

## Behaviour

- The choice is kept on each device: `localStorage` key `harness.theme`; the iPhone shell also
  keeps it in the app's settings so the next launch paints the native screens in it.
- The computer's colour scheme never changes the theme.
- Both `app.html` files apply the saved theme before the first paint. The Mac window is shown only
  after its page has loaded. The iPhone launch screen is a static dark screen for both themes.
- The Mac window and iPhone shell follow the page's `theme-color` meta.
- When the choice cannot be saved, Settings says so.

## Proof

- `packages/hub/tests/e2e/hub-appearance.spec.ts`: persistence, no flash at first paint, and a
  3:1 contrast scan of Hub pages in both themes at desktop and phone widths.
- `packages/reports/test/utils/shared-primitives/app-theme.test.ts` and
  `packages/reports/test/config/shared-primitives/app-theme-colors.test.ts`.
- `packages/desktop/test/utils/follow-app-theme.test.ts`.

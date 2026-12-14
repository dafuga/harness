# Private feedback preview for 33w6av

Local assembly base `24267cc2e71`. Keep this history local. Apply the supplied patch in a private assembly checkout. No activation or deploy.

## Wiring for 62m56d

In the generated `packages/hub/src/routes/preview/+layout.svelte`, remove the old sample FeedbackWidget import, topbarActions feedback snippet, old sample handler and topbar feedback styles. Leave unrelated account controls intact. Remove the old capturePage, cropScreenshot and watchPasswordFields imports and watcher if unused. The widget owns its watcher. Keep the existing Chief button and phone menu. The assembly generator is owned by 62m56d.

Add these imports to the generated layout.

```ts
import FeedbackWidget from '../../components/projects-sessions/FeedbackWidget.svelte';
import { linkedFeedback, type Feedback } from '../../components/projects-sessions/feedbackDelivery';
```

Return `client` from `openLinked(actor)`. Keep sample mode offline.

```ts
async function sendFeedback(input: Feedback) {
  if (forceSignIn || forcedDataMode !== 'live' || !session.actor) throw new Error('Unavailable');
  const connection = linked();
  if (connection.actor !== session.actor.id) throw new Error('Unavailable');
  await linkedFeedback(connection.client, import.meta.env.VITE_HUB_FEEDBACK_HOST ?? '')(input);
}
```

Inside HubPagesShell, use this snippet once. The shell reserves the row beside Chief above the phone menu. Navigation, actor and mode changes reset the selection.

```svelte
{#snippet feedbackAction()}
  {#key session.actor.id + ':' + forcedDataMode + ':' + page.url.pathname}
    <FeedbackWidget send={sendFeedback} sample={forcedDataMode !== 'live'} />
  {/key}
{/snippet}
```

## Settings and storage

- In the test fixture only, the default URL or `?fail` selects a deterministic offline sender. The button, note and console say MOCK. Sample mode without simulation disables Send. Never configure a mock in production.
- A later authorized private preview requires existing Hub sign-in, live Tasks mode, remote.relay and a linked online web session. `VITE_HUB_FEEDBACK_HOST` is the designated Mac's 40-hex public host ID from the signed-in linked list. Have Chief of Staff confirm the pin and exact Mac before building a connected preview. No fallback host.
- Only after separate approval, the matching updated Desktop and native Tracker processes on that Mac both need `HARNESS_HUB_FEEDBACK_PREVIEW=1`. Tracker must be reachable at its existing loopback address on port 7701. No owner override, CACHE, D1, new credential or relay limit change. Leave these settings unset for this handoff.
- A dedicated feedback message uses the existing encrypted mutation envelope. There is no ordinary chat dispatch. The HTTP feedback endpoint returns 410. The Mac saves a mode 0600 JSON document under `~/.local/state/harness/hub-feedback/<uuid>.json`. It contains the note, pathname without query or hash, target, text, viewport width and PNG data URL. Only the local reference and digest enter the sensitive Chief of Staff task. The image is bounded to 48,000 characters and the whole payload to 60,000 UTF-8 bytes. A failed confirmation leaves the document available for an identical retry.
- Disable by removing the preview flags and the mount in a future approved package. Preserve private files.

## Proof

Run Hub component tests for feedback delivery and capture. With both receiver patches and the separate integration test overlay applied, `FEEDBACK_REAL_TEST=1` in feedback-wire.test.ts exercises an encrypted in-memory device and a throwaway SQLite Tracker with a zero-dollar budget. The relay, account listing and loopback HTTP transport are simulated. The Hub maintainer refreshes synthetic fixture fields when the protocol changes.

From packages/hub build the standalone test site with `vite build tests/e2e/feedback-preview --mode test --config tests/e2e/feedback-preview/vite.config.ts --outDir <absolute-site>`. Run browser checks in an isolated app on harbor-mbp-2 with one worker. Put feedback.spec.ts in the static site root and run Playwright there with `FEEDBACK_FIXTURE=1`. It serves only the bundled files via intercepted requests. For the joined test, set `FEEDBACK_BROWSER_FIXTURE` to that absolute site path in addition to the real-test flag. The test-only browser binding passes the crop to the encrypted test connection. No production accounts, live data or paid services.

import { describe, expect, test } from 'vitest';
import { normalizeProposalPlan } from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

describe('DraftEditor minimal sample verifyUi proof', () => {
	test('proves normalized DraftEditor plan passes verifyUi with 0 issues and no sr-only hacks', () => {
		const raw = {
			target: 'DraftEditor',
			kind: 'component' as const,
			design: [{ viewport: 'desktop' as const, html: '<main><section class="draft-ed" role="dialog"><header class="ed-head"><button class="ed-close">×</button></header><div class="ed-body"><div class="ed-context"></div><textarea class="ed-textarea"></textarea></div><footer class="ed-foot"><button class="ed-btn ed-btn--cancel">Cancel</button><button class="ed-btn ed-btn--save">Save</button><button class="ed-btn ed-btn--send">Send</button></footer></section></main>', css: '' }],
			bindings: [],
			inventory: [],
			states: [{ name: 'populated', when: 'Open', shows: 'Editor', fixtureProps: {} }],
			issues: []
		};
		const { plan } = normalizeProposalPlan(raw);
		const svelte = `<script lang="ts">
import type { DraftEditorProps } from './DraftEditor.types';
import { linkSegments } from '$reports/utils/strings/linkSegments';
let { draft = null, unsavedChanges = false, conflictError = null, preservedText = null, newRecipients = [], loading = false, loadError = null, saveDraft, sendDraft, showLatestText, keepMyText, cancelEdit, close }: DraftEditorProps = $props();
let pending = $state(false);
let body = $state('');
let toText = $state('');
const currentBody = $derived(body || draft?.message.body || '');
const currentTo = $derived(toText || (draft ? draft.message.to.join(', ') : ''));
const isEmail = $derived(draft?.message.channel === 'gmail');
const canSubmit = $derived(!pending && !conflictError && Boolean(currentBody.trim()) && Boolean(currentTo.trim()));
async function handleSave() {
	if (!draft || !canSubmit) return;
	pending = true;
	try { await saveDraft?.({ id: draft.id, revision: draft.revision }, { to: [currentTo.trim()], cc: [], body: currentBody }); } finally { pending = false; }
}
async function handleSend() {
	if (!draft || !canSubmit || draft.canSend === false) return;
	pending = true;
	try { await sendDraft?.({ id: draft.id, revision: draft.revision }, { to: [currentTo.trim()], cc: [], body: currentBody }); } finally { pending = false; }
}
function handleClose() { close?.(); }
function handleKey(event: KeyboardEvent) { if (event.key === 'Escape') close?.(); }
</script>
{#if loading}
  <div class="ed-status" data-part="DraftEditor" data-status="loading" data-field="loading">{loading ? 'Loading draft editor…' : ''}</div>
{:else if loadError}
  <div class="ed-status" data-part="DraftEditor" data-status="error" data-field="loadError">{loadError}</div>
{:else if !draft}
  <div class="ed-status" data-part="DraftEditor">No draft open.</div>
{:else}
  <section class="draft-ed" data-part="DraftEditor" data-field="draft" data-unsaved={unsavedChanges} role="dialog" aria-label="Edit draft">
    <header class="ed-head">
      <h2 class="ed-title">Edit draft</h2>
      {#if unsavedChanges}<span class="ed-dirty-pill">Unsaved changes</span>{/if}
      <button type="button" class="ed-close" data-action="close" aria-label="Close" onclick={handleClose} onkeydown={handleKey}>×</button>
    </header>
    <div class="ed-body">
      <div class="ed-context">
        <p>{draft.message.channel} · {draft.message.account}</p>
        {#if draft.message.thread?.url}
          {#each linkSegments(draft.message.thread.url) as seg (seg.text)}
            {#if seg.href}<a href={seg.href} target="_blank" rel="noopener noreferrer">{draft.message.thread.label}</a>{/if}
          {/each}
        {/if}
      </div>
      <label class="ed-field">{isEmail ? 'To' : 'Channel / Recipient'}<input class="ed-input" bind:value={toText} /></label>
      <label class="ed-field">Message<textarea class="ed-textarea" bind:value={body}></textarea></label>
      {#if conflictError}
        <div class="ed-banner ed-banner--err" data-field="conflictError" role="alert">
          <span>{conflictError}</span>
          {#if preservedText}<div class="ed-preserved" data-field="preservedText">{preservedText}</div>{/if}
          <button type="button" class="ed-btn ed-btn--show-latest" data-action="showLatestText" onclick={showLatestText}>Show latest text</button>
          <button type="button" class="ed-btn ed-btn--keep-mine" data-action="keepMyText" onclick={keepMyText}>Keep my text</button>
        </div>
      {/if}
      {#if newRecipients.length > 0}<p class="ed-quiet-recipient" data-field="newRecipients">New recipient: {newRecipients.join(', ')}</p>{/if}
    </div>
    <footer class="ed-foot">
      <button type="button" class="ed-btn ed-btn--cancel" data-action="cancelEdit" disabled={pending} onclick={cancelEdit}>Cancel</button>
      <button type="button" class="ed-btn ed-btn--save" data-action="saveDraft" disabled={!canSubmit} onclick={handleSave}>Save</button>
      <button type="button" class="ed-btn ed-btn--send" data-action="sendDraft" disabled={!canSubmit || draft.canSend === false} onclick={handleSend}>Send</button>
    </footer>
  </section>
{/if}
<style>
.draft-ed{width:100%;box-sizing:border-box;display:flex;flex-direction:column}
.ed-head,.ed-foot{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ed-btn{min-height:44px;padding:0 14px}
.ed-textarea{font-family:inherit}
@media(max-width:640px){.draft-ed{min-height:100%;border-radius:0}}
</style>`;

		const bundle = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/components/DraftEditor.svelte', content: svelte }]
		});
		const issues = verifyUi(plan as unknown as UiWiringPlan, bundle);
		expect(issues).toEqual([]);
	});
});

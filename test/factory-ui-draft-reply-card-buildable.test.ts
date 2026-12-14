import { describe, expect, test } from 'vitest';
import { normalizeProposalPlan } from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

describe('DraftReplyCard minimal sample verifyUi proof', () => {
	test('proves normalized DraftReplyCard plan passes verifyUi with 0 issues and no sr-only hacks', () => {
		const raw = {
			target: 'DraftReplyCard',
			kind: 'component' as const,
			design: [{ viewport: 'desktop' as const, html: '<main><article class="outgoing-card"><header class="outgoing-header"></header><div class="outgoing-incoming"></div><p class="outgoing-body"></p><footer class="outgoing-actions"><button class="po-action outgoing-discard">Discard</button><button class="po-action outgoing-primary">Send</button></footer></article></main>', css: '' }],
			bindings: [],
			inventory: [],
			states: [{ name: 'populated', when: 'Ready', shows: 'Draft card', fixtureProps: {} }],
			issues: []
		};
		const { plan } = normalizeProposalPlan(raw);
		const svelte = `<script lang="ts">
import type { DraftReplyCardProps } from './DraftReplyCard.types';
import { linkSegments } from '$reports/utils/strings/linkSegments';
let { draft = null, incomingSummary = null, changedNotice = null, pendingDiscard = false, loading = false, loadError = null, sendDraft, editDraft, discardDraft, undoDiscard }: DraftReplyCardProps = $props();
let pending = $state(false);
const editable = $derived(draft !== null && draft.status === 'draft' && (draft.delivery === 'idle' || draft.delivery === 'failed'));
async function handleSend() {
	if (!draft || !editable || pending || draft.canSend === false) return;
	pending = true;
	try { await sendDraft?.({ id: draft.id, revision: draft.revision }); } finally { pending = false; }
}
async function handleDiscard() {
	if (!draft || !editable || pending) return;
	pending = true;
	try { await discardDraft?.({ id: draft.id, revision: draft.revision }); } finally { pending = false; }
}
function handleEdit() {
	if (!draft || !editable || pending) return;
	editDraft?.({ id: draft.id, revision: draft.revision });
}
</script>
{#if loading}
  <div class="outgoing-status" data-part="DraftReplyCard" data-status="loading" data-field="loading">{loading ? 'Loading draft…' : ''}</div>
{:else if loadError}
  <div class="outgoing-status" data-part="DraftReplyCard" data-status="error" data-field="loadError">{loadError}</div>
{:else if !draft}
  <div class="outgoing-status" data-part="DraftReplyCard">No draft to review.</div>
{:else}
  <article class="outgoing-card" data-part="DraftReplyCard" data-field="draft" data-discarding={pendingDiscard} data-delivery={draft.status === 'draft' ? draft.delivery : draft.status}>
    <header class="outgoing-header">
      <div class="outgoing-account">
        <span class="outgoing-channel">{draft.message.channel}</span>
        <span>{draft.message.account}</span>
      </div>
      <span class="po-state" role="status">{draft.status === 'draft' ? draft.delivery : draft.status}</span>
    </header>
    <div class="outgoing-subject">
      <h3>{draft.message.subject || draft.message.channel}</h3>
      {#if editable}
        <button type="button" class="po-action outgoing-edit" data-action="editDraft" disabled={pending} onclick={handleEdit}>Edit</button>
      {/if}
    </div>
    {#if incomingSummary}
      <div class="outgoing-incoming" data-field="incomingSummary">
        <span class="outgoing-incoming-meta">From {incomingSummary.from}</span>
        <p class="outgoing-incoming-text">{incomingSummary.excerpt}</p>
      </div>
    {/if}
    <p class="outgoing-body">{draft.message.body}</p>
    {#if changedNotice}
      <p class="outgoing-notice" data-kind="changed" data-field="changedNotice" role="status">{changedNotice}</p>
    {/if}
    {#if pendingDiscard}
      <p class="outgoing-notice" role="status">Discarding. <button type="button" class="po-action outgoing-undo" data-action="undoDiscard" onclick={undoDiscard}>Undo</button></p>
    {/if}
    {#if draft.delivery === 'unconfirmed'}
      <p class="outgoing-notice" role="status">Check the sending service for its delivery status.</p>
    {/if}
    {#if editable && draft.canSend === false}
      <p class="outgoing-notice" role="status">This sending account is unavailable.</p>
    {/if}
    {#if editable || draft.delivery === 'sending'}
      <footer class="outgoing-actions">
        <button type="button" class="po-action outgoing-discard" data-action="discardDraft" disabled={pending || !editable} onclick={handleDiscard}>Discard</button>
        <button type="button" class="po-action outgoing-primary" data-action="sendDraft" disabled={pending || !editable || draft.canSend === false} onclick={handleSend}>{draft.delivery === 'failed' ? 'Retry send' : 'Send'}</button>
      </footer>
    {:else if draft.status === 'sent' && draft.receipt?.url}
      {#each linkSegments(draft.receipt.url) as seg (seg.text)}
        {#if seg.href}<a class="outgoing-receipt" href={seg.href} target="_blank" rel="noopener noreferrer">View receipt</a>{/if}
      {/each}
    {/if}
  </article>
{/if}
<style>
.outgoing-card{width:100%;box-sizing:border-box;display:grid;gap:12px;padding:16px}
.outgoing-header,.outgoing-subject,.outgoing-actions{display:flex;align-items:center;gap:8px}
.po-action{min-height:44px;padding:0 14px}
</style>`;

		const bundle = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/components/DraftReplyCard.svelte', content: svelte }]
		});
		const issues = verifyUi(plan as unknown as UiWiringPlan, bundle);
		expect(issues).toEqual([]);
	});
});

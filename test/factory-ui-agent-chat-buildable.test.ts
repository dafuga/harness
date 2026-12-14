import { describe, expect, test } from 'vitest';
import { normalizeProposalPlan } from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

describe('AgentChat minimal sample verifyUi proof', () => {
	test('proves normalized AgentChat plan passes verifyUi with 0 issues and no sr-only hacks', () => {
		const raw = {
			target: 'AgentChat',
			kind: 'component' as const,
			design: [{ viewport: 'desktop' as const, html: '<main><section class="ac-shell"><header class="ac-head"><button class="ac-back">‹</button><button class="ac-close">×</button></header><div class="ac-list"></div><div class="ac-messages"></div><footer class="ac-composer"><textarea class="ac-input"></textarea><button class="ac-send">Send</button></footer></section></main>', css: '' }],
			bindings: [],
			inventory: [],
			states: [{ name: 'populated', when: 'Open', shows: 'Thread', fixtureProps: {} }],
			issues: []
		};
		const { plan } = normalizeProposalPlan(raw);
		const svelte = `<script lang="ts">
import type { AgentChatProps } from './AgentChat.types';
import { timeLabel } from '$reports/helpers/strings/formatTime';
import { linkSegments } from '$reports/utils/strings/linkSegments';
let { view = 'thread', chats = [], activeAgent = null, conversation = 'ready', messages = [], draft = '', sendError = null, unconfirmedNotice = null, loadingEarlier = false, sessionDivider = null, locked = false, loading = false, loadError = null, selectAgent, sendMessage, onDraftChange, retrySend, loadEarlier, openChatsList, openWhatIsShown, openPrivacy, requestApproval, close }: AgentChatProps = $props();
let text = $state('');
let pending = $state(false);
const currentText = $derived(text || draft || '');
const canSend = $derived(!pending && !loading && !locked && Boolean(currentText.trim()));
function handleDraftInput(e: Event) { text = (e.currentTarget as HTMLTextAreaElement).value; onDraftChange?.(text); }
async function handleSend() {
	if (!canSend) return;
	pending = true;
	try { await sendMessage?.({ text: currentText.trim() }); text = ''; } finally { pending = false; }
}
function handleKey(event: KeyboardEvent) { if (event.key === 'Escape') close?.(); }
</script>
{#if loading}
  <div class="ac-status" data-part="AgentChat" data-status="loading" data-field="loading">{loading ? 'Loading conversation…' : ''}</div>
{:else if loadError}
  <div class="ac-status" data-part="AgentChat" data-status="error" data-field="loadError">{loadError}</div>
{:else}
  <section class="ac-shell" data-part="AgentChat" data-field="view" data-view={view} onkeydown={handleKey}>
    <header class="ac-head" data-field="activeAgent">
      <button type="button" class="ac-back" data-action="openChatsList" onclick={openChatsList}>‹</button>
      <h2 class="ac-title">{activeAgent ? activeAgent.name : 'Chats'}</h2>
      <button type="button" class="ac-close" data-action="close" onclick={close}>×</button>
    </header>
    {#if locked}
      <div class="ac-privacy-lock" data-field="locked">
        <p>{locked ? 'Approve this browser to open encrypted chats.' : ''}</p>
        <button type="button" class="ac-request-approval" data-action="requestApproval" onclick={requestApproval}>Request approval</button>
      </div>
    {:else if view === 'chats'}
      <div class="ac-list" data-field="chats">
        {#each chats as item (item.id)}
          <button type="button" class="ac-chat-row" data-action="selectAgent" onclick={() => selectAgent?.(item.id)}>
            <span>{item.name}</span><span>{item.preview}</span><span>{timeLabel(item.time)}</span>
          </button>
        {/each}
      </div>
    {:else if view === 'whatIsShown'}
      <div class="ac-info-panel"><p>Shown as messages, folded counts only, never terminal output or secrets.</p></div>
    {:else}
      <div class="ac-messages" data-field="messages" data-conversation={conversation} data-chat-scroll="messages">
        {#if loadingEarlier}<div class="ac-earlier-status" data-field="loadingEarlier">{loadingEarlier ? 'Loading earlier messages…' : ''}</div>{/if}
        <button type="button" class="ac-load-earlier" data-action="loadEarlier" onclick={loadEarlier}>Load earlier messages</button>
        {#if sessionDivider}<div class="ac-session-sep" data-field="sessionDivider">{sessionDivider}</div>{/if}
        {#if conversation === 'none'}
          <p data-field="conversation">No conversation yet</p>
        {:else if messages.length === 0}
          <p>No messages yet. Send a message below.</p>
        {:else}
          {#each messages as msg (msg.id)}
            <div class="cm-row">
              <div class="cm-bubble">
                {#each linkSegments(msg.text) as seg (seg.text)}
                  {#if seg.href}<a href={seg.href} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
                {/each}
              </div>
              <span class="cm-meta">{timeLabel(msg.time)}</span>
            </div>
          {/each}
        {/if}
      </div>
      {#if sendError}
        <div class="ac-banner--err" data-field="sendError" role="alert">
          <span>{sendError}</span>
          <button type="button" class="ac-retry-send" data-action="retrySend" onclick={retrySend}>Try again</button>
        </div>
      {/if}
      {#if unconfirmedNotice}
        <div class="ac-banner--warn" data-field="unconfirmedNotice" role="status">
          <span>{unconfirmedNotice}</span>
          <button type="button" class="ac-retry-send" data-action="retrySend" onclick={retrySend}>Try again</button>
        </div>
      {/if}
      <footer class="ac-composer">
        <textarea class="ac-input" data-field="draft" data-action="onDraftChange" value={draft} oninput={handleDraftInput} placeholder="Message agent"></textarea>
        <button type="button" class="ac-send" data-action="sendMessage" disabled={!canSend} onclick={handleSend}>Send</button>
      </footer>
      <div class="ac-foot-links">
        <button type="button" class="ac-what-shown" data-action="openWhatIsShown" onclick={openWhatIsShown}>What is shown</button>
        <button type="button" class="ac-privacy-btn" data-action="openPrivacy" onclick={openPrivacy}>Privacy</button>
      </div>
    {/if}
  </section>
{/if}
<style>
.ac-shell{width:100%;box-sizing:border-box;display:flex;flex-direction:column}
.ac-messages{overflow-y:auto;flex:1}
.ac-send{min-height:44px;padding:0 16px}
@media(max-width:640px){.ac-shell{min-height:100%;border-radius:0}}
</style>`;

		const bundle = JSON.stringify({
			files: [{ path: 'packages/reports/src/built/components/AgentChat.svelte', content: svelte }]
		});
		const issues = verifyUi(plan as unknown as UiWiringPlan, bundle);
		expect(issues).toEqual([]);
	});
});

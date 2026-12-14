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
import ActionButton from './ActionButton.svelte';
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
      <ActionButton label="‹" variant="secondary" ariaLabel="Back" onclick={openChatsList} />
      <h2 class="ac-title">{activeAgent ? activeAgent.name : 'Chats'}</h2>
      <ActionButton label="×" variant="secondary" ariaLabel="Close chat" onclick={close} />
    </header>
    {#if locked}
      <div class="ac-privacy-lock" data-field="locked">
        <p>{locked ? 'Approve this browser to open encrypted chats.' : ''}</p>
        <ActionButton label="Request approval" variant="primary" onclick={requestApproval} />
      </div>
    {:else if view === 'chats'}
      <div class="ac-list" data-field="chats">
        {#each chats as item (item.id)}
          <div class="ac-chat-row">
            <span>{item.name}</span><span>{item.preview}</span><span>{timeLabel(item.time)}</span>
            <ActionButton label="Open" variant="secondary" onclick={() => selectAgent(item.id)} />
          </div>
        {/each}
      </div>
    {:else if view === 'whatIsShown'}
      <div class="ac-info-panel"><p>Shown as messages, folded counts only, never terminal output or secrets.</p></div>
    {:else}
      <div class="ac-messages" data-field="messages" data-conversation={conversation} data-chat-scroll="messages">
        {#if loadingEarlier}<div class="ac-earlier-status" data-field="loadingEarlier">{loadingEarlier ? 'Loading earlier messages…' : ''}</div>{/if}
        <ActionButton label="Load earlier messages" variant="secondary" onclick={loadEarlier} />
        {#if sessionDivider}<div class="ac-session-sep" data-field="sessionDivider">{sessionDivider}</div>{/if}
        {#if conversation === 'none'}
          <p data-field="conversation">{conversation === 'none' ? 'No conversation yet' : ''}</p>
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
          <ActionButton label="Try again" variant="secondary" onclick={retrySend} />
        </div>
      {/if}
      {#if unconfirmedNotice}
        <div class="ac-banner--warn" data-field="unconfirmedNotice" role="status">
          <span>{unconfirmedNotice}</span>
          <ActionButton label="Try again" variant="secondary" onclick={retrySend} />
        </div>
      {/if}
      <footer class="ac-composer">
        <textarea class="ac-input" data-field="draft" data-action="onDraftChange" value={draft} oninput={handleDraftInput} placeholder="Message agent"></textarea>
        <ActionButton label="Send" variant="primary" disabled={!canSend} onclick={handleSend} />
      </footer>
      <div class="ac-foot-links">
        <ActionButton label="What is shown" variant="secondary" onclick={openWhatIsShown} />
        <ActionButton label="Privacy" variant="secondary" onclick={openPrivacy} />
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

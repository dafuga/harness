<script lang="ts">
import type { ChiefOfStaffWidgetProps } from './ChiefOfStaffWidget.types';
let { computers = [], draft = "", messages = [], close, onDraftChange, sendChiefMessage }: ChiefOfStaffWidgetProps = $props();
let draftText = $state(draft);
let sending = $state(false);

let errorMsg = $state<string | null>(null);
async function handleSend() {
	if (sending || !draftText.trim()) return;
	const original = draftText;
	sending = true;
	errorMsg = null;
	try {
		const reply = await sendChiefMessage({ text: original.trim() });
		if (reply !== true && (!reply || !reply.ok)) {
			errorMsg = "Could not confirm delivery. Check messages before sending again.";
			return;
		}
		if (draftText === original) {
			draftText = "";
			onDraftChange("");
		}
	} catch {
		errorMsg = "Could not confirm delivery.";
	} finally {
		sending = false;
	}
}
</script>

<section class="cos-widget" data-part="ChiefOfStaffWidget" aria-label="Chief of Staff chat">
  <header class="cos-widget-header">
    <div class="cos-widget-brand">
      <span class="cos-mark" aria-hidden="true"><svg data-brand-mark="modular-h" aria-hidden="true" fill="currentColor" width="22" height="22" viewBox="0 0 32 32"><rect x="0" y="0" width="10" height="10"/><rect x="22" y="0" width="10" height="10"/><rect x="11" y="11" width="10" height="10"/><rect x="0" y="22" width="10" height="10"/><rect x="22" y="22" width="10" height="10"/></svg></span>
      <div class="cos-widget-title-wrap">
        <h2 class="cos-widget-title">Chief of Staff</h2>
        {#if computers.length}<span class="cos-widget-status" data-field="computers">{computers[0].name} · {computers[0].online ? 'linked' : 'offline'}</span>{/if}
      </div>
    </div>
    <button type="button" class="cos-close-btn" aria-label="Close Chief of Staff" data-action="close" onclick={close}>&times;</button>
  </header>
  <div class="cos-messages" data-field="messages">
    {#if messages.length}
      <span class="cos-day-divider">{messages[0].time.slice(11, 16)}</span>
      {#each messages as row (row.id)}
        <div class={row.author === 'Chief of Staff' || row.author === 'agent' ? 'cos-msg cos-msg--assistant' : 'cos-msg cos-msg--user'}>
          <div class="cos-msg-meta"><span class="cos-msg-author">{row.author === 'agent' ? 'Chief of Staff' : row.author === 'you' ? 'You' : row.author}</span><span>{row.time.slice(11, 16)}</span></div>
          <div class="cos-bubble">{row.text}</div>
        </div>
      {/each}
    {:else}
      <p class="cos-empty-copy">No messages yet</p>
    {/if}
  </div>
  {#if errorMsg}<div class="cos-notice cos-notice--error" role="alert">{errorMsg}</div>{/if}
  <div class="cos-composer">
    <textarea class="cos-composer-input" data-field="draft" data-action="onDraftChange" rows="1" placeholder="Message Chief of Staff…" aria-label="Message Chief of Staff" bind:value={draftText} oninput={(event) => onDraftChange(event.currentTarget.value)}></textarea>
    <button type="button" class="cos-send-btn" data-action="sendChiefMessage" onclick={handleSend} disabled={sending || !draftText.trim()}>Send</button>
  </div>
</section>

<style>
section.cos-widget{position:fixed;right:24px;bottom:24px;width:100%;max-width:400px;height:540px;background:var(--hx-color-surface-card);border:1px solid var(--hx-color-border);border-radius:16px;box-shadow:0 18px 44px rgba(13,26,38,.22),0 2px 8px rgba(13,26,38,.08);display:flex;flex-direction:column;overflow:hidden;z-index:20;padding:0;margin:0;color:var(--hx-color-text);font-family:var(--hx-font-family-body);font-size:14px;line-height:1.45;box-sizing:border-box}
section.cos-widget *,section.cos-widget *::before,section.cos-widget *::after{box-sizing:border-box}
section.cos-widget .cos-widget-header{background:#0d1a26;color:#f2f5fa;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid #1f3144;flex-shrink:0}
section.cos-widget .cos-widget-brand{display:flex;align-items:center;gap:10px;min-width:0}
section.cos-widget .cos-mark{width:24px;height:24px;border-radius:7px;background:#14273a;border:1px solid #1f3144;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;color:#f3c33b}
section.cos-widget .cos-widget-title-wrap{display:flex;flex-direction:column;min-width:0}
section.cos-widget .cos-widget-title{margin:0;font-size:15px;font-weight:700;color:#f2f5fa;line-height:1.2}
section.cos-widget .cos-widget-status{font-size:11px;color:#8fa1b8;display:inline-flex;align-items:center;gap:5px;margin-top:2px;min-width:0;overflow-wrap:anywhere;flex-wrap:wrap}
section.cos-widget .cos-status-dot{width:6px;height:6px;border-radius:50%;background:#34d399;display:inline-block;flex-shrink:0}
section.cos-widget button.cos-close-btn{appearance:none;width:44px;height:44px;border-radius:999px;border:1px solid #1f3144;background:#14273a;color:#f2f5fa;font-family:var(--hx-font-family-body);font-size:16px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
section.cos-widget button.cos-close-btn:focus-visible,section.cos-widget button.cos-send-btn:focus-visible,section.cos-widget textarea.cos-composer-input:focus-visible{outline:2px solid var(--hx-color-primary-line);outline-offset:2px}
section.cos-widget .cos-messages{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:14px;background:#faf8f2;min-width:0}
section.cos-widget .cos-day-divider{align-self:center;font-size:11px;font-weight:600;color:var(--hx-color-text-muted);background:var(--hx-color-surface-card);border:1px solid var(--hx-color-border);border-radius:999px;padding:2px 10px}
section.cos-widget .cos-msg{display:flex;flex-direction:column;gap:4px;max-width:86%;min-width:0}
section.cos-widget .cos-msg--user{align-self:flex-end;align-items:flex-end}
section.cos-widget .cos-msg--assistant{align-self:flex-start;align-items:flex-start}
section.cos-widget .cos-msg-meta{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--hx-color-text-muted);padding:0 2px;flex-wrap:wrap;min-width:0;overflow-wrap:anywhere}
section.cos-widget .cos-msg-author{font-weight:600;color:var(--hx-color-text-supporting);min-width:0;overflow-wrap:anywhere}
section.cos-widget .cos-bubble{padding:10px 12px;border-radius:14px;font-size:13px;line-height:1.45;border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card);color:var(--hx-color-text);min-width:0;overflow-wrap:anywhere}
section.cos-widget .cos-msg--user .cos-bubble{background:#0d1a26;color:#f2f5fa;border-color:#0d1a26;border-bottom-right-radius:4px}
section.cos-widget .cos-msg--assistant .cos-bubble{border-bottom-left-radius:4px}
section.cos-widget .cos-empty-copy{margin:0;font-size:12px;color:var(--hx-color-text-supporting);max-width:240px;min-width:0;overflow-wrap:anywhere}
section.cos-widget .cos-notice{border-radius:10px;padding:10px 12px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface);display:flex;flex-direction:column;gap:8px;font-size:12px}
section.cos-widget .cos-notice--error{background:#fdf2f2;border-color:#f1c4c7;color:var(--hx-color-error-ink)}
section.cos-widget .cos-composer{padding:12px 14px;background:var(--hx-color-surface-card);border-top:1px solid var(--hx-color-border);display:flex;align-items:flex-end;gap:8px;flex-shrink:0}
section.cos-widget textarea.cos-composer-input{flex:1;min-width:0;min-height:38px;padding:8px 12px;border-radius:12px;border:1px solid var(--hx-color-border);background:#fdfcf8;color:var(--hx-color-text);font-family:var(--hx-font-family-body);font-size:13px;resize:none}
section.cos-widget button.cos-send-btn{appearance:none;height:38px;padding:0 16px;border-radius:999px;border:1px solid #0d1a26;background:#0d1a26;color:#f2f5fa;font-family:var(--hx-font-family-body);font-size:13px;font-weight:600;cursor:pointer;flex-shrink:0}
section.cos-widget button.cos-send-btn[disabled]{opacity:.48;cursor:not-allowed}
@media (max-width:1024px){section.cos-widget{width:100%;max-width:400px;height:540px}}
@media (max-width:600px){section.cos-widget{inset:0;width:100%;max-width:100%;height:100%;border-radius:0;border:none}section.cos-widget .cos-widget-header{padding:12px 16px}section.cos-widget .cos-widget-title{font-size:16px}section.cos-widget .cos-widget-status{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}section.cos-widget .cos-mark{width:28px;height:28px;border-radius:8px}section.cos-widget button.cos-close-btn{min-width:44px;min-height:44px;width:44px;height:44px;font-size:20px}section.cos-widget .cos-msg{max-width:88%}section.cos-widget .cos-bubble{padding:11px 13px;font-size:14px}section.cos-widget .cos-composer{padding:12px 16px;gap:10px}section.cos-widget textarea.cos-composer-input{min-height:44px;padding:10px 14px;border-radius:14px;font-size:14px;line-height:1.4}section.cos-widget button.cos-send-btn{min-height:44px;height:44px;padding:0 18px;font-size:14px}}
</style>
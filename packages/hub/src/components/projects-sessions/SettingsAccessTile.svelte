<script lang="ts">
let { id = "", title = "", subtitle = "", value = "", actionLabel = "", iconKind = "", available = false, highlighted = false }: { id: string; title: string; subtitle: string; value: string; actionLabel: string; iconKind: string; available: boolean; highlighted: boolean } = $props();
</script>

<article class="card" class:highlighted data-part="settings-access-cards">
  <div class="identity">
    <span class="icon" aria-hidden="true">
      {#if iconKind === 'gear'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.7 3.8h4.6l.5 2a7 7 0 0 1 1.3.8l2-.6 2.3 4-1.5 1.4a7 7 0 0 1 0 1.4l1.5 1.4-2.3 4-2-.6a7 7 0 0 1-1.3.8l-.5 2H9.7l-.5-2a7 7 0 0 1-1.3-.8l-2 .6-2.3-4 1.5-1.4a7 7 0 0 1 0-1.4L3.6 10l2.3-4 2 .6a7 7 0 0 1 1.3-.8z"/><circle cx="12" cy="12" r="2.6"/></svg>
      {:else if iconKind === 'devices'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M9 18h6M3 7v10M21 7v10"/></svg>
      {:else if iconKind === 'building'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6M9 10h.01M15 10h.01"/></svg>
      {:else if iconKind === 'monitor'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="15" rx="1"/><path d="M9 21h6M12 18v3M8 7h8M8 11h8M8 14h5"/></svg>
      {/if}
    </span>
    <div class="identity-copy"><div class="title">{title}</div><div class="subtitle">{subtitle}</div></div>
  </div>
  <div class="bottom">
    <div class="value">{value}</div>
    <button type="button" data-setting-id={id} disabled={!available}>{actionLabel}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{#if iconKind === 'monitor'}<path d="M12 3v12m-4-4 4 4 4-4M5 19h14"/>{:else}<path d="M4 12h15m-5-5 5 5-5 5"/>{/if}</svg></button>
  </div>
</article>

<style>
  .card{box-sizing:border-box;width:100%;max-width:320px;aspect-ratio:1;padding:24px;display:flex;flex-direction:column;justify-content:space-between;border:1px solid #ccd5df;border-radius:20px;background:#f0f3f9;box-shadow:0 1px 2px #13263a0b;color:#102031;font-family:Arial,sans-serif}.card.highlighted{border-color:#f3bf33;border-top:4px solid #f5c333;padding-top:21px;background:linear-gradient(180deg,#f8edc5 0%,#f8fafc 48%)}.identity{display:flex;align-items:center;gap:12px;min-width:0}.icon{display:grid;place-items:center;flex:0 0 40px;height:40px;border:1px solid #cdd6e0;border-radius:12px;background:#e2e7ed;color:#344456}.highlighted .icon{background:#fff;border-color:#f0c34a}.icon svg{width:21px;height:21px}.identity-copy{min-width:0}.title{font-size:16px;font-weight:700;line-height:1.2;overflow-wrap:anywhere}.subtitle{margin-top:4px;font-size:13px;color:#536174;line-height:1.2}.highlighted .subtitle{color:#765600}.bottom{min-width:0}.value{margin-bottom:18px;font-size:24px;font-weight:700;letter-spacing:-.035em;line-height:1.15;overflow-wrap:anywhere}button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;max-width:100%;padding:0 16px;border:1px solid #aab6c4;border-radius:999px;background:#f8fafc;color:#102031;font:600 14px Arial,sans-serif;cursor:pointer}button svg{flex:none;width:16px;height:16px}.highlighted button{border-color:#f5c333;background:#f5c333}button:disabled{cursor:not-allowed;opacity:.55}button:focus-visible{outline:3px solid #1a657c;outline-offset:3px}
  @media(max-width:1100px){.card{padding:18px}.card.highlighted{padding-top:15px}}
  @media(max-width:600px){.card{padding:12px;border-radius:14px}.card.highlighted{padding-top:9px}.identity{gap:8px}.icon{flex-basis:30px;height:30px;border-radius:9px}.icon svg{width:17px;height:17px}.title{font-size:13px}.subtitle{font-size:11px;margin-top:2px}.value{font-size:16px;margin-bottom:8px}button{min-height:44px;padding:0 10px;gap:5px;font-size:12px}button svg{width:14px;height:14px}}
</style>
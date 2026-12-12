<script lang="ts">
  let { id = "", source = "", time = "", title = "", recurrence = "", highlighted = false }: { id: string; source: string; time: string; title: string; recurrence: string; highlighted: boolean } = $props();
</script>

<article class="hx-card ny-tile" class:highlighted data-part="scheduled-run-tiles">
  <div class="ny-tile-head">
    <span class="ny-icon" aria-hidden="true">
      {#if source.toLowerCase() === 'tracker'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M8 3v4M16 3v4M4 9h16M8 13h8M8 16h5"/></svg>
      {:else}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/></svg>
      {/if}
    </span>
    <div class="ny-meta"><div class="ny-project">{source}</div><div class="ny-kind">{time} · Lisbon</div></div>
  </div>
  <div class="ny-bottom"><h2 class="ny-q">{title}</h2><p class="ny-recurrence">{recurrence}</p><button class="ny-review" type="button" data-run-id={id}>Open chat <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M14 7l5 5-5 5"/></svg></button></div>
</article>

<style>
  .ny-tile{box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;width:100%;max-width:320px;aspect-ratio:1;padding:24px;border:1px solid #ccd5df;border-radius:20px;background:#f0f3f8;color:#102030;font-family:Inter,system-ui,sans-serif;box-shadow:0 1px 2px #17283a0d}.ny-tile.highlighted{border-color:#efbd32;border-top:5px solid #f8c331;padding-top:20px;background:linear-gradient(180deg,#f8eabb 0%,#f8fafb 52%)}.ny-tile-head{display:flex;align-items:center;gap:12px;min-width:0}.ny-icon{display:grid;flex:0 0 40px;place-items:center;height:40px;border:1px solid #cbd5e1;border-radius:12px;background:#e2e8ef;color:#3c4c60}.highlighted .ny-icon{border-color:#edc552;background:#fff;color:#102030}.ny-icon svg{width:20px;height:20px}.ny-meta{min-width:0}.ny-project{font-size:16px;font-weight:700;overflow-wrap:anywhere}.ny-kind{margin-top:3px;color:#526071;font-size:12px}.ny-q{margin:0;font-size:20px;line-height:1.2;letter-spacing:-.03em;overflow-wrap:anywhere}.ny-recurrence{margin:7px 0 12px;color:#526071;font-size:13px;font-weight:600}.ny-review{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:1px solid #aab7c5;border-radius:999px;background:#f8fafb;color:#102030;font:600 14px Inter,system-ui,sans-serif;white-space:nowrap;cursor:pointer}.highlighted .ny-review{border-color:#f8c331;background:#f8c331}.ny-review svg{width:16px;height:16px}.ny-review:focus-visible{outline:3px solid #527ca8;outline-offset:2px}@media(max-width:540px){.ny-tile{padding:12px;border-radius:14px}.ny-tile.highlighted{padding-top:8px}.ny-tile-head{gap:7px}.ny-icon{flex-basis:28px;height:28px;border-radius:8px}.ny-icon svg{width:15px;height:15px}.ny-project{font-size:12px}.ny-kind{font-size:10px}.ny-q{font-size:14px}.ny-recurrence{font-size:10px;margin:4px 0 8px}.ny-review{min-height:34px;padding:0 10px;font-size:11px;gap:4px}.ny-review svg{width:13px;height:13px}}
</style>
<script lang="ts">
  let { runs = [], dateLabel = "", selectedSource = "" }: { runs: { id: string; source: string; time: string; title: string; recurrence: string; highlighted: boolean }[]; dateLabel: string; selectedSource: string } = $props();

  let activeSource = $derived(selectedSource.toLowerCase());
  let visibleRuns = $derived(activeSource === '' || activeSource === 'all' ? runs : runs.filter((row) => row.source.toLowerCase() === activeSource));
</script>

<main class="ny" data-part="scheduled-overview" aria-labelledby="ny-title">
  <header class="ny-head">
    <div>
      <div class="ny-title-line"><h1 id="ny-title">Scheduled</h1><span class="hx-pill" aria-label={`${visibleRuns.length} visible runs`}>{visibleRuns.length}</span></div>
      <p class="ny-summary">Upcoming runs · Lisbon{#if dateLabel} · {dateLabel}{/if}</p>
    </div>
    <div class="ny-filter" aria-label="Filter by source">
      <button type="button" data-source="All" aria-pressed={activeSource === '' || activeSource === 'all'}>All</button>
      <button type="button" data-source="Tracker" aria-pressed={activeSource === 'tracker'}>Tracker</button>
      <button type="button" data-source="Claude" aria-pressed={activeSource === 'claude'}>Claude</button>
    </div>
  </header>
  {#if visibleRuns.length}
    <ul class="ny-grid">
      {#each visibleRuns as row (row.id)}
        <li>
          <article class:highlighted={row.highlighted} class="hx-card ny-tile">
            <div class="ny-tile-head">
              <span class="ny-icon" aria-hidden="true">
                {#if row.source.toLowerCase() === 'tracker'}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M8 3v4M16 3v4M4 9h16M8 13h8M8 16h5"/></svg>
                {:else}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/></svg>
                {/if}
              </span>
              <div class="ny-meta"><div class="ny-project">{row.source}</div><div class="ny-kind">{row.time} · Lisbon</div></div>
            </div>
            <div class="ny-bottom"><h2 class="ny-q">{row.title}</h2><p class="ny-recurrence">{row.recurrence}</p><button class="ny-review" type="button" data-run-id={row.id}>Open chat <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M14 7l5 5-5 5"/></svg></button></div>
          </article>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="ny-empty">No upcoming runs.</p>
  {/if}
</main>

<style>
  .ny{width:100%;padding:0;background:#f2efe3;color:#102030;font-family:Inter,system-ui,sans-serif}.ny-head{display:flex;align-items:end;justify-content:space-between;gap:20px;margin-bottom:28px}.ny-title-line{display:flex;align-items:center;gap:12px}h1{margin:0;font-size:clamp(28px,3vw,46px);line-height:1.1;letter-spacing:-.04em}.hx-pill{display:inline-grid;place-items:center;min-width:30px;height:30px;padding:0 5px;box-sizing:border-box;border:1px solid #e7bd44;border-radius:50%;background:#f9e7a7;color:#705000;font-size:14px;font-weight:700}.ny-summary{margin:12px 0 0;color:#405064;font-size:16px}.ny-filter{display:flex;flex-shrink:0;align-items:center;padding:3px;border:1px solid #d1d9e2;border-radius:999px;background:#f0f3f8}.ny-filter button{border:0;border-radius:999px;background:transparent;color:#526071;padding:12px 15px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer}.ny-filter button[aria-pressed="true"]{background:#fff;color:#102030;box-shadow:0 0 0 1px #d1d9e2}.ny-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px;list-style:none;margin:0;padding:0}.ny-grid li{min-width:0}.ny-tile{box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;aspect-ratio:1;padding:24px;border:1px solid #ccd5df;border-radius:20px;background:#f8fafb;box-shadow:0 1px 2px #17283a0d}.ny-grid li:nth-child(4n+2) .ny-tile{background:#eff3f9}.ny-grid li:nth-child(4n+3) .ny-tile{background:#f8fafb}.ny-grid li:nth-child(4n+4) .ny-tile{background:#e9ebef}.ny-grid .ny-tile.highlighted{border-color:#efbd32;border-top:5px solid #f8c331;padding-top:20px;background:linear-gradient(180deg,#f8eabb 0%,#f8fafb 52%)}.ny-tile-head{display:flex;align-items:center;gap:12px;min-width:0}.ny-icon{display:grid;flex:0 0 40px;place-items:center;height:40px;border:1px solid #cbd5e1;border-radius:12px;background:#e2e8ef;color:#3c4c60}.highlighted .ny-icon{border-color:#edc552;background:#fff;color:#102030}.ny-icon svg{width:20px;height:20px}.ny-meta{min-width:0}.ny-project{font-size:16px;font-weight:700;overflow-wrap:anywhere}.ny-kind{margin-top:3px;color:#526071;font-size:12px}.ny-q{margin:0;font-size:20px;line-height:1.2;letter-spacing:-.03em;overflow-wrap:anywhere}.ny-recurrence{margin:7px 0 12px;color:#526071;font-size:13px;font-weight:600}.ny-review{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:1px solid #aab7c5;border-radius:999px;background:#f8fafb;color:#102030;font:600 14px Inter,system-ui,sans-serif;white-space:nowrap;cursor:pointer}.highlighted .ny-review{border-color:#f8c331;background:#f8c331}.ny-review svg{width:16px;height:16px}.ny-empty{color:#526071}.ny button:focus-visible{outline:3px solid #527ca8;outline-offset:2px}@media(max-width:1000px){.ny-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}}@media(max-width:540px){.ny-head{align-items:flex-start;flex-direction:column;gap:14px;margin-bottom:16px}.ny-summary{font-size:12px;margin-top:6px}.ny-filter button{padding:9px 12px;font-size:12px}.ny-grid{gap:10px}.ny-tile{padding:12px;border-radius:14px}.ny-grid .ny-tile.highlighted{padding-top:8px}.ny-tile-head{gap:7px}.ny-icon{flex-basis:28px;height:28px;border-radius:8px}.ny-icon svg{width:15px;height:15px}.ny-project{font-size:12px}.ny-kind{font-size:10px}.ny-q{font-size:14px}.ny-recurrence{font-size:10px;margin:4px 0 8px}.ny-review{min-height:34px;padding:0 10px;font-size:11px;gap:4px}.ny-review svg{width:13px;height:13px}}
</style>
<script lang="ts">
  let { id = "", name = "", mark = "", appCount = 0, status = "", activity = "" }: { id: string; name: string; mark: string; appCount: number; status: string; activity: string } = $props();
</script>

<article class="card" data-part="project-summaries">
  <div class="identity">
    <span class="mark" aria-hidden="true">
      {#if mark === 'checkerboard'}
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/></svg>
      {:else if mark === 'calendar'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 3v6M16 3v6M5 10h14M9 14h6M9 17h4"/></svg>
      {:else if mark === 'house'}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6M5 10h14M6 10v9M18 10v9M4 20h16M10 19v-6h4v6"/></svg>
      {:else}
        {name.slice(0, 1).toUpperCase()}
      {/if}
    </span>
    <div class="identity-copy"><div class="name">{name}</div><div class="meta">{appCount} {appCount === 1 ? 'app' : 'apps'} · {status}</div></div>
  </div>
  <div class="bottom"><div class="activity">{activity}</div><button type="button" data-project-id={id}>Open project <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg></button></div>
</article>

<style>
  .card{box-sizing:border-box;width:100%;max-width:320px;aspect-ratio:1;min-width:0;padding:20px 24px 24px;display:flex;flex-direction:column;justify-content:space-between;border:1px solid #edb933;border-top:5px solid #f5c333;border-radius:20px;background:linear-gradient(180deg,#f8edc8 0%,#f8fafb 52%);color:#101f2d;font-family:Inter,system-ui,sans-serif}.identity{display:flex;align-items:center;gap:12px;min-width:0}.mark{flex:none;width:40px;height:40px;display:grid;place-items:center;box-sizing:border-box;border:1px solid #e8bd50;border-radius:12px;background:#fff;color:#152433;font-size:16px}.mark svg{width:22px;height:22px}.identity-copy{min-width:0}.name{font-size:16px;font-weight:700;overflow-wrap:anywhere}.meta{margin-top:3px;color:#765100;font-size:13px;overflow-wrap:anywhere}.activity{font-size:20px;font-weight:700;letter-spacing:-.025em;overflow-wrap:anywhere}.bottom{min-width:0}button{display:inline-flex;align-items:center;justify-content:center;gap:10px;margin-top:18px;padding:12px 16px;border:1px solid #f4bf2b;border-radius:999px;background:#f8c438;color:#102030;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}button svg{width:16px;height:16px;flex:none}button:focus-visible{outline:3px solid #876300;outline-offset:3px}@media(max-width:600px){.card{padding:8px 12px 12px;border-radius:14px}.identity{gap:7px}.mark{width:30px;height:30px;border-radius:8px}.mark svg{width:17px;height:17px}.name{font-size:12px}.meta{font-size:9px}.activity{font-size:14px}button{margin-top:8px;padding:8px 9px;font-size:11px;gap:5px}button svg{width:13px;height:13px}}
</style>
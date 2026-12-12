<script lang="ts">
  let { projects = [] }: { projects: { id: string; name: string; mark: string; appCount: number; status: string; activity: string }[] } = $props();
</script>

<section class="projects" data-part="projects-overview" aria-labelledby="projects-heading">
  <header class="heading">
    <div class="heading-line"><h1 id="projects-heading">Projects</h1><span class="count" aria-label={`${projects.length} projects`}>{projects.length}</span></div>
    <p>Shared workspaces and recent activity.</p>
  </header>
  {#if projects.length === 0}
    <p class="empty">No projects to show.</p>
  {:else}
    <div class="grid">
      {#each projects as row, index (row.id)}
        <article class:lead={index === 0} class="card">
          <div class="identity">
            <span class="mark" aria-hidden="true">
              {#if row.mark === 'checkerboard'}
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/></svg>
              {:else if row.mark === 'calendar'}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 3v6M16 3v6M5 10h14M9 14h6M9 17h4"/></svg>
              {:else if row.mark === 'house'}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6M5 10h14M6 10v9M18 10v9M4 20h16M10 19v-6h4v6"/></svg>
              {:else}
                {row.name.slice(0, 1).toUpperCase()}
              {/if}
            </span>
            <div class="identity-copy"><div class="name">{row.name}</div><div class="meta">{row.appCount} {row.appCount === 1 ? 'app' : 'apps'} · {row.status}</div></div>
          </div>
          <div class="card-bottom"><div class="activity">{row.activity}</div><button type="button" data-project-id={row.id}>Open project <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg></button></div>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .projects{width:100%;padding:0;color:#101f2d;background:#f2efe3;font-family:Inter,system-ui,sans-serif}.heading{margin-bottom:38px}.heading-line{display:flex;align-items:center;gap:14px}h1{margin:0;font-size:48px;line-height:1.08;letter-spacing:-.045em}.count{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;border:1px solid #e9b42d;border-radius:999px;background:#f9e8a9;color:#725000;font-size:15px;font-weight:600}.heading p{margin:16px 0 0;color:#34465a;font-size:18px}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}.card{box-sizing:border-box;aspect-ratio:1;min-width:0;padding:24px;display:flex;flex-direction:column;justify-content:space-between;border:1px solid #ccd5e0;border-radius:20px;background:#f8fafb;box-shadow:0 1px 2px #15293b0d}.card:nth-child(4n+2){background:#f0f3f9}.card:nth-child(4n){background:#e9ebef}.card.lead{border-color:#edb933;border-top:5px solid #f5c333;padding-top:20px;background:linear-gradient(180deg,#f8edc8 0%,#f8fafb 52%)}.identity{display:flex;align-items:center;gap:12px;min-width:0}.mark{flex:none;width:40px;height:40px;display:grid;place-items:center;box-sizing:border-box;border:1px solid #cdd6e1;border-radius:12px;background:#e1e6ed;color:#334456;font-size:16px}.lead .mark{border-color:#e8bd50;background:#fff}.mark svg{width:22px;height:22px}.identity-copy{min-width:0}.name{font-size:16px;font-weight:700;overflow-wrap:anywhere}.meta{margin-top:3px;color:#59697b;font-size:13px;overflow-wrap:anywhere}.lead .meta{color:#765100}.activity{font-size:20px;font-weight:700;letter-spacing:-.025em;overflow-wrap:anywhere}.card-bottom{min-width:0}button{display:inline-flex;align-items:center;justify-content:center;gap:10px;margin-top:18px;padding:12px 16px;border:1px solid #acb9c8;border-radius:999px;background:#f8fafb;color:#102030;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}button svg{width:16px;height:16px;flex:none}.lead button{border-color:#f4bf2b;background:#f8c438}button:focus-visible{outline:3px solid #876300;outline-offset:3px}.empty{color:#59697b}@media(max-width:1100px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:600px){.heading{margin-bottom:20px}.heading-line{gap:9px}h1{font-size:32px}.count{min-width:24px;height:24px;font-size:12px}.heading p{margin-top:5px;font-size:14px}.grid{gap:10px}.card{padding:12px;border-radius:14px}.card.lead{padding-top:8px}.identity{gap:7px}.mark{width:30px;height:30px;border-radius:8px}.mark svg{width:17px;height:17px}.name{font-size:12px}.meta{font-size:9px}.activity{font-size:14px}button{margin-top:8px;padding:8px 9px;font-size:11px;gap:5px}button svg{width:13px;height:13px}}
</style>
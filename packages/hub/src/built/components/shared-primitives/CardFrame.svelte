<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="frame" data-part="CardFrame">
  <header><h2>{heading}</h2><span class="count">{count}</span></header>
  {#if rows.length > 0}
    <ul>
      {#each rows as row}
        <li><div class="title">{row.title}</div><div class="details"><span>{row.dueLabel}</span><span>{row.sourceLabel}</span></div></li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .frame{box-sizing:border-box;width:100%;padding:24px;border:1px solid #ccd5e0;border-radius:20px;background:#f8fafb;color:#101f2d;font-family:Inter,system-ui,sans-serif}header{display:flex;align-items:center;gap:10px}h2{margin:0;font-size:20px;line-height:1.2;letter-spacing:-.025em}.count{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 4px;box-sizing:border-box;border:1px solid #e9b42d;border-radius:999px;background:#f9e8a9;color:#725000;font-size:13px;font-weight:600}ul{list-style:none;margin:20px 0 0;padding:0}li+li{margin-top:16px;padding-top:16px;border-top:1px solid #e1e6ed}.title{font-weight:700;overflow-wrap:anywhere}.details{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:5px;color:#59697b;font-size:13px}
</style>
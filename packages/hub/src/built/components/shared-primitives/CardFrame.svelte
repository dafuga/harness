<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="card-frame" data-part="CardFrame">
  <header><h2>{heading}</h2><span class="count">{count}</span></header>
  {#if rows.length}
    <ul>{#each rows as row}<li><strong>{row.title}</strong><span>{row.dueLabel}</span><span>{row.sourceLabel}</span></li>{/each}</ul>
  {:else}
    <p class="empty">No items.</p>
  {/if}
</section>

<style>
  .card-frame{box-sizing:border-box;width:100%;padding:24px;border:1px solid #ccd5df;border-radius:20px;background:#f8fafb;color:#102030;font-family:Inter,system-ui,sans-serif}header{display:flex;align-items:center;gap:12px}h2{margin:0;font-size:20px;line-height:1.2}.count{display:inline-grid;place-items:center;min-width:28px;height:28px;padding:0 4px;box-sizing:border-box;border:1px solid #e7bd44;border-radius:999px;background:#f9e7a7;color:#705000;font-size:13px;font-weight:700}ul{display:grid;gap:16px;margin:20px 0 0;padding:0;list-style:none}li{display:grid;gap:4px}li strong{font-size:16px}li span,.empty{color:#526071;font-size:13px}.empty{margin:20px 0 0}
</style>
<script lang="ts">
let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="frame" data-part="CardFrame" aria-label={heading}>
  <header class="frame-heading"><h2>{heading}</h2><span class="count">{count}</span></header>
  {#if rows.length}
    <ul>
      {#each rows as row}
        <li><div class="row-title">{row.title}</div><div class="row-meta"><span>{row.dueLabel}</span><span>{row.sourceLabel}</span></div></li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No items available.</p>
  {/if}
</section>

<style>
  .frame{box-sizing:border-box;width:100%;padding:24px;border:1px solid #ccd5df;border-radius:20px;background:#f8fafc;color:#102031;font-family:Arial,sans-serif}.frame-heading{display:flex;align-items:baseline;justify-content:space-between;gap:12px}.frame-heading h2{margin:0;font-size:18px;line-height:1.2}.count{font-size:14px;font-weight:700}ul{margin:16px 0 0;padding:0;list-style:none}li{padding:12px 0;border-top:1px solid #e0e5eb}.row-title{font-size:15px;font-weight:700}.row-meta{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:5px;color:#536174;font-size:13px}.empty{margin:16px 0 0;color:#536174;font-size:14px}
</style>
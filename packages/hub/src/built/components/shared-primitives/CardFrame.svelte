<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="frame" data-part="CardFrame">
  <div class="heading"><h2>{heading}</h2><span class="count">{count}</span></div>
  {#if rows.length > 0}
    <ul>
      {#each rows as row}
        <li><div class="row-title">{row.title}</div><div class="details"><span>{row.dueLabel}</span><span>{row.sourceLabel}</span></div></li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .frame { box-sizing: border-box; padding: 24px; border: 1px solid #ccd5e0; border-radius: 20px; background: #f8fafc; color: #0d1b29; font-family: Inter, system-ui, sans-serif; }
  .heading { display: flex; align-items: baseline; gap: 8px; }
  h2 { margin: 0; font-size: 20px; line-height: 1.2; }
  .count { color: #765300; font-size: 1.25rem; font-weight: 700; }
  ul { display: grid; gap: 14px; margin: 20px 0 0; padding: 0; list-style: none; }
  li { min-width: 0; }
  .row-title { font-weight: 650; }
  .details { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 4px; color: #536276; font-size: 13px; }
</style>
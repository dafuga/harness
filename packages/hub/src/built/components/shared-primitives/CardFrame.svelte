<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="frame" data-part="CardFrame">
  <header><h2>{heading}</h2><span class="count">{count}</span></header>
  {#if rows.length}
    <ul>
      {#each rows as row}
        <li><div class="title">{row.title}</div><div class="details"><span>{row.dueLabel}</span><span>{row.sourceLabel}</span></div></li>
      {/each}
    </ul>
  {:else}
    <p class="empty">No items.</p>
  {/if}
</section>

<style>
  .frame { box-sizing: border-box; padding: 24px; border: 1px solid #cfd7e0; border-radius: 20px; background: #f8fafb; color: #101f2e; font-family: Inter, system-ui, sans-serif; }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  h2 { margin: 0; font-size: 1.25rem; line-height: 1.2; }
  .count { color: #596879; font-weight: 600; }
  ul { list-style: none; margin: 16px 0 0; padding: 0; }
  li { padding: 12px 0; border-top: 1px solid #dce2e8; }
  .title { font-weight: 650; }
  .details { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 4px; color: #596879; font-size: .875rem; }
  .empty { margin: 16px 0 0; color: #596879; }
</style>
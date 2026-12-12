<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="card-frame" data-part="CardFrame">
  <header class="card-frame-header">
    <h2 class="card-frame-heading">{heading}</h2>
    <span class="card-frame-count">{count}</span>
  </header>

  {#if rows.length > 0}
    <ul class="card-frame-list">
      {#each rows as row}
        <li class="card-frame-row">
          <span class="row-title">{row.title}</span>
          <div class="row-meta">
            {#if row.dueLabel}
              <span class="row-due">{row.dueLabel}</span>
            {/if}
            {#if row.sourceLabel}
              <span class="row-source">{row.sourceLabel}</span>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="card-frame-empty">No items</p>
  {/if}
</section>

<style>
  .card-frame {
    width: 100%;
    box-sizing: border-box;
    background: #fcfbf7;
    border: 1px solid #e6e1d3;
    border-radius: 14px;
    padding: 16px 20px;
    color: #17191c;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }

  .card-frame-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid #ece8dc;
  }

  .card-frame-heading {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    color: #17191c;
  }

  .card-frame-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    padding: 2px 8px;
    border-radius: 9999px;
    background: #efeae0;
    color: #4f565e;
    font-size: 12px;
    font-weight: 600;
  }

  .card-frame-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .card-frame-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid #ece8dc;
  }

  .card-frame-row:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }

  .row-title {
    font-size: 14px;
    font-weight: 600;
    color: #17191c;
    min-width: 0;
  }

  .row-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
    font-size: 12px;
    color: #6b727a;
  }

  .row-due {
    font-weight: 500;
  }

  .row-source {
    color: #5f666e;
  }

  .card-frame-empty {
    margin: 12px 0 0;
    font-size: 13px;
    color: #6b727a;
  }
</style>

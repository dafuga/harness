<script lang="ts">
  let { heading = "", count = "", rows = [] }: { heading: string; count: string; rows: { title: string; dueLabel: string; sourceLabel: string }[] } = $props();
</script>

<section class="card-frame" data-part="CardFrame">
  {#if heading || count !== ""}
    <header class="card-header">
      {#if heading}
        <h3 class="card-heading">{heading}</h3>
      {/if}
      {#if count !== ""}
        <span class="card-count">{count}</span>
      {/if}
    </header>
  {/if}

  {#if rows.length === 0}
    <p class="empty-rows">No items.</p>
  {:else}
    <ul class="card-rows">
      {#each rows as row}
        <li class="card-row">
          <span class="row-title">{row.title}</span>
          {#if row.dueLabel || row.sourceLabel}
            <div class="row-meta">
              {#if row.dueLabel}
                <span class="row-due">{row.dueLabel}</span>
              {/if}
              {#if row.sourceLabel}
                <span class="row-source">{row.sourceLabel}</span>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .card-frame {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px 20px;
    border-radius: 14px;
    border: 1px solid #e5e0d0;
    background-color: #ffffff;
    color: #18181b;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }

  .card-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  .card-heading {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    line-height: 1.3;
    color: #18181b;
    overflow-wrap: anywhere;
  }

  .card-count {
    font-size: 13px;
    font-weight: 600;
    color: #57534e;
    white-space: nowrap;
  }

  .empty-rows {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: #78716c;
  }

  .card-rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .card-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 10px;
    border-top: 1px solid #f0ece0;
  }

  .card-row:first-child {
    padding-top: 0;
    border-top: 0;
  }

  .row-title {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.35;
    color: #18181b;
    overflow-wrap: anywhere;
  }

  .row-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    line-height: 1.4;
    color: #57534e;
  }

  .row-due,
  .row-source {
    overflow-wrap: anywhere;
  }
</style>

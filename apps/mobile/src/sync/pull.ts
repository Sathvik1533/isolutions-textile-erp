// BASELINE (careless first version, replaced in the fix step). No retry, no timeout, no limits,
// moves the cursor before applying.
import { SyncError } from './errors';
import { applyPage } from './apply';
import { parsePage } from './validate';
import type { PullOptions, PullResult, SyncState } from './types';

export async function pullChanges(options: PullOptions): Promise<PullResult> {
  let state: SyncState = { store: options.store, cursor: options.cursor };
  let pagesApplied = 0;
  let recordsApplied = 0;
  try {
    for (;;) {
      const raw = await options.fetchPage(
        {
          tenantId: options.store.tenantId,
          cursor: state.cursor,
          pageSize: options.pageSize ?? 50,
        },
        new AbortController().signal,
      );
      const page = parsePage(raw, state.cursor);
      state = { store: state.store, cursor: page.nextCursor };
      state = applyPage(state, page);
      pagesApplied += 1;
      recordsApplied += page.records.length;
      if (!page.hasMore) break;
    }
    return { status: 'complete', ...state, pagesApplied, recordsApplied };
  } catch (error) {
    return {
      status: 'failed',
      ...state,
      pagesApplied,
      recordsApplied,
      error: error instanceof SyncError ? error : new SyncError('INTERNAL'),
    };
  }
}

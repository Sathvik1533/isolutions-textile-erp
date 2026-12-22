import { ApiClientError, createRequestId, parseProblemResponse } from '../auth/apiClient';
import { MappedAuthError, sessionManager } from '../auth/sessionManager';
import { contextApi } from './contextApi';
import type {
  ContextEntityOption,
  ContextLabels,
  ContextOptionItem,
  ContextOptionsParams,
  ContextOptionsResponse,
  ContextSelection,
  ContextSnapshot,
  FinancialYearOption,
  MappedContextError,
  SelectableContextLevel,
} from './types';

type ContextListener = (snapshot: ContextSnapshot) => void;

const INITIAL_SNAPSHOT: ContextSnapshot = {
  status: 'idle',
  selection: null,
  labels: {},
  currentStep: null,
  revokedNotice: false,
  levelRestartNotice: false,
  error: null,
};

const AUTH_ENDED_CODES = new Set([
  'AUTH_REQUIRED',
  'AUTH_TOKEN_INVALID',
  'AUTH_SESSION_ENDED',
  'AUTH_SESSION_EXPIRED',
]);

let generation = 0;
let activeSid: string | undefined;
let snapshot: ContextSnapshot = INITIAL_SNAPSHOT;
let inFlightLoad: {
  readonly sid: string | undefined;
  readonly generation: number;
  readonly promise: Promise<void>;
} | null = null;
let inFlightSelect: Promise<void> | null = null;
let inFlightSwitch: Promise<void> | null = null;
let inFlightRetry: Promise<void> | null = null;
let lastFailedOp: (() => Promise<void>) | null = null;
const listeners = new Set<ContextListener>();

function notify(): void {
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function setSnapshot(next: ContextSnapshot): void {
  snapshot = next;
  notify();
}

function isAuthEndedError(err: unknown): boolean {
  if (err instanceof MappedAuthError) {
    return err.status === 401 || AUTH_ENDED_CODES.has(err.code);
  }
  if (err instanceof ApiClientError) {
    return err.status === 401 || AUTH_ENDED_CODES.has(err.code);
  }
  return false;
}

function mapContextError(
  err: unknown,
  options?: { readonly forceRetryable?: boolean },
): MappedContextError {
  if (err instanceof ApiClientError) {
    const isUnavailable =
      err.code === 'AUTH_UNAVAILABLE' ||
      err.code === 'NETWORK_ERROR' ||
      err.code === 'REQUEST_TIMEOUT' ||
      err.status === 503;
    const isInternal = err.code === 'INTERNAL_ERROR' || err.status >= 500;
    const isValidation = err.code === 'VALIDATION_ERROR' || err.status === 400;
    const isNotFoundOrRevoked =
      err.status === 404 || err.code === 'NOT_FOUND' || err.code === 'CONTEXT_REVOKED';

    if (isUnavailable) {
      return {
        status: err.status,
        code: err.code,
        title: 'Service unavailable',
        message: 'Temporarily unavailable. Try again shortly.',
        requestId: err.requestId || createRequestId(),
        retryable: true,
      };
    }

    if (isInternal) {
      return {
        status: err.status || 500,
        code: err.code || 'INTERNAL_ERROR',
        title: 'Something went wrong',
        message: 'Something went wrong on our side. Please try again.',
        requestId: err.requestId || createRequestId(),
        retryable: true,
      };
    }

    if (isValidation) {
      return {
        status: err.status || 400,
        code: err.code || 'VALIDATION_ERROR',
        title: 'Invalid selection',
        message: 'Please select a valid option and try again.',
        requestId: err.requestId || createRequestId(),
        retryable: false,
      };
    }

    return {
      status: err.status,
      code: err.code || 'INTERNAL_ERROR',
      title: 'Unable to load context',
      message: 'Unable to verify your company context. Please try again.',
      requestId: err.requestId || createRequestId(),
      retryable: options?.forceRetryable ?? (isNotFoundOrRevoked ? true : err.retryable),
    };
  }

  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    title: 'Something went wrong',
    message: 'Something went wrong on our side. Please try again.',
    requestId: createRequestId(),
    retryable: true,
  };
}

function isEntityOption(item: ContextOptionItem): item is ContextEntityOption {
  return 'name' in item;
}

function isFinancialYearOption(item: ContextOptionItem): item is FinancialYearOption {
  return 'label' in item;
}

function mergeLabelsForSelection(
  prevLabels: ContextLabels,
  step: ContextOptionsResponse | null,
  level: SelectableContextLevel,
  id: string,
): ContextLabels {
  const matched = step?.options.find((opt) => opt.id === id);

  if (level === 'company') {
    return {
      company: matched && isEntityOption(matched) ? matched.name : prevLabels.company,
      companyCode: matched && isEntityOption(matched) ? matched.code : prevLabels.companyCode,
    };
  }

  if (level === 'branch') {
    return {
      company: prevLabels.company,
      companyCode: prevLabels.companyCode,
      branch: matched && isEntityOption(matched) ? matched.name : prevLabels.branch,
      branchCode: matched && isEntityOption(matched) ? matched.code : prevLabels.branchCode,
    };
  }

  if (level === 'outlet') {
    return {
      company: prevLabels.company,
      companyCode: prevLabels.companyCode,
      branch: prevLabels.branch,
      branchCode: prevLabels.branchCode,
      outlet: matched && isEntityOption(matched) ? matched.name : prevLabels.outlet,
      outletCode: matched && isEntityOption(matched) ? matched.code : prevLabels.outletCode,
    };
  }

  return {
    ...prevLabels,
    financial_year:
      matched && isFinancialYearOption(matched) ? matched.label : prevLabels.financial_year,
  };
}

function reconcileLabelsWithStep(
  labels: ContextLabels,
  res: ContextOptionsResponse,
): ContextLabels {
  const next: {
    company?: string;
    companyCode?: string;
    branch?: string;
    branchCode?: string;
    outlet?: string;
    outletCode?: string;
    financial_year?: string;
  } = {};

  if (res.selected.company !== null) {
    if (labels.company !== undefined) next.company = labels.company;
    if (labels.companyCode !== undefined) next.companyCode = labels.companyCode;
  }
  if (res.selected.branch !== null) {
    if (labels.branch !== undefined) next.branch = labels.branch;
    if (labels.branchCode !== undefined) next.branchCode = labels.branchCode;
  }
  if (res.selected.outlet !== null && !res.skipped.includes('outlet')) {
    if (labels.outlet !== undefined) next.outlet = labels.outlet;
    if (labels.outletCode !== undefined) next.outletCode = labels.outletCode;
  }
  if (res.selected.financial_year !== null) {
    if (labels.financial_year !== undefined) next.financial_year = labels.financial_year;
  }

  return next;
}

function buildParamsForSelection(
  step: ContextOptionsResponse | null,
  level: SelectableContextLevel,
  id: string,
): ContextOptionsParams {
  const selected = step?.selected;
  switch (level) {
    case 'company':
      return { company: id };
    case 'branch':
      return {
        company: selected?.company ?? undefined,
        branch: id,
      };
    case 'outlet':
      return {
        company: selected?.company ?? undefined,
        branch: selected?.branch ?? undefined,
        outlet: id,
      };
    case 'financial_year':
      return {
        company: selected?.company ?? undefined,
        branch: selected?.branch ?? undefined,
        outlet: selected?.outlet ?? undefined,
        financial_year: id,
      };
  }
}

function buildParentPrefixParams(
  step: ContextOptionsResponse | null,
  level: SelectableContextLevel,
): ContextOptionsParams {
  const selected = step?.selected;
  switch (level) {
    case 'company':
      return {};
    case 'branch':
      return {
        company: selected?.company ?? undefined,
      };
    case 'outlet':
      return {
        company: selected?.company ?? undefined,
        branch: selected?.branch ?? undefined,
      };
    case 'financial_year':
      return {
        company: selected?.company ?? undefined,
        branch: selected?.branch ?? undefined,
        outlet: selected?.outlet ?? undefined,
      };
  }
}

function hasAnyOptionParam(params: ContextOptionsParams): boolean {
  return Boolean(params.company || params.branch || params.outlet || params.financial_year);
}

async function submitSelection(
  selection: ContextSelection,
  labels: ContextLabels,
  notices: { readonly revokedNotice: boolean; readonly levelRestartNotice: boolean },
  opts?: {
    readonly existingGen?: number;
    readonly allowNotFoundRecovery?: boolean;
    readonly allowRevokedRestart?: boolean;
  },
): Promise<void> {
  const isStandalone = opts?.existingGen === undefined;
  const myGen = opts?.existingGen ?? ++generation;
  const allowNotFoundRecovery = opts?.allowNotFoundRecovery ?? true;
  const allowRevokedRestart = opts?.allowRevokedRestart ?? true;

  if (isStandalone) {
    inFlightLoad = null;
    lastFailedOp = null;
    setSnapshot({
      ...snapshot,
      status: 'loading',
      error: null,
    });
  }

  try {
    const saved = await contextApi.putContext(selection);
    if (myGen !== generation) {
      return;
    }
    if (saved.state === 'selected') {
      lastFailedOp = null;
      setSnapshot({
        status: 'selected',
        selection: {
          company: saved.company,
          branch: saved.branch,
          outlet: saved.outlet,
          financial_year: saved.financial_year,
        },
        labels,
        currentStep: null,
        revokedNotice: false,
        levelRestartNotice: false,
        error: null,
      });
      return;
    }
    await restartRootOptions(false, false, { existingGen: myGen });
  } catch (err) {
    if (myGen !== generation) {
      return;
    }
    await handleContextError(err, myGen, {
      labels,
      levelRestartNotice: notices.levelRestartNotice,
      allowRevokedRestart,
      retryOp: allowNotFoundRecovery
        ? () =>
            submitSelection(selection, labels, notices, {
              allowNotFoundRecovery,
              allowRevokedRestart,
            })
        : () => restartRootOptions(false, true),
      onNotFound: allowNotFoundRecovery ? () => recoverFromNotFound({}, myGen, true) : undefined,
    });
  }
}

async function applyOptionsResponse(
  res: ContextOptionsResponse,
  labels: ContextLabels,
  myGen: number,
  notices: { readonly revokedNotice: boolean; readonly levelRestartNotice: boolean },
  opts?: {
    readonly allowPutNotFoundRecovery?: boolean;
    readonly allowRevokedRestart?: boolean;
  },
): Promise<void> {
  if (myGen !== generation) {
    return;
  }

  if (res.state === 'no_access') {
    lastFailedOp = null;
    setSnapshot({
      status: 'no_access',
      selection: null,
      labels: {},
      currentStep: res,
      revokedNotice: false,
      levelRestartNotice: false,
      error: null,
    });
    return;
  }

  const reconciledLabels = reconcileLabelsWithStep(labels, res);

  if (res.level === 'complete') {
    const { company, branch, outlet, financial_year } = res.selected;
    if (!company || !branch || !financial_year) {
      lastFailedOp = () => restartRootOptions(notices.revokedNotice, notices.levelRestartNotice);
      setSnapshot({
        status: 'error',
        selection: null,
        labels: {},
        currentStep: res,
        revokedNotice: notices.revokedNotice,
        levelRestartNotice: notices.levelRestartNotice,
        error: {
          status: 500,
          code: 'INTERNAL_ERROR',
          title: 'Something went wrong',
          message: 'Incomplete context selection received from server.',
          requestId: createRequestId(),
          retryable: true,
        },
      });
      return;
    }

    const selection: ContextSelection = {
      company,
      branch,
      outlet: outlet ?? null,
      financial_year,
    };

    await submitSelection(selection, reconciledLabels, notices, {
      existingGen: myGen,
      allowNotFoundRecovery: opts?.allowPutNotFoundRecovery ?? true,
      allowRevokedRestart: opts?.allowRevokedRestart ?? true,
    });
    return;
  }

  lastFailedOp = null;
  setSnapshot({
    status: 'needs_selection',
    selection: null,
    labels: reconciledLabels,
    currentStep: res,
    revokedNotice: notices.revokedNotice,
    levelRestartNotice: notices.levelRestartNotice,
    error: null,
  });
}

async function restartRootOptions(
  revokedNotice: boolean,
  levelRestartNotice: boolean,
  opts?: { readonly existingGen?: number },
): Promise<void> {
  const isStandalone = opts?.existingGen === undefined;
  const myGen = opts?.existingGen ?? ++generation;

  if (isStandalone) {
    inFlightLoad = null;
    lastFailedOp = null;
    setSnapshot({
      ...snapshot,
      status: 'loading',
      selection: null,
      labels: {},
      error: null,
    });
  }

  try {
    const res = await contextApi.getOptions({});
    if (myGen !== generation) {
      return;
    }
    await applyOptionsResponse(
      res,
      {},
      myGen,
      { revokedNotice, levelRestartNotice },
      { allowPutNotFoundRecovery: true, allowRevokedRestart: false },
    );
  } catch (err) {
    if (myGen !== generation) {
      return;
    }
    await handleContextError(err, myGen, {
      labels: {},
      allowRevokedRestart: false,
      retryOp: () => restartRootOptions(revokedNotice, levelRestartNotice),
    });
  }
}

async function recoverFromNotFound(
  parentPrefix: ContextOptionsParams,
  myGen: number,
  alreadyAtRoot = false,
): Promise<void> {
  if (myGen !== generation) {
    return;
  }

  const labelsBefore = snapshot.labels;

  if (!alreadyAtRoot && hasAnyOptionParam(parentPrefix)) {
    try {
      const parentRes = await contextApi.getOptions(parentPrefix);
      if (myGen !== generation) {
        return;
      }
      await applyOptionsResponse(
        parentRes,
        labelsBefore,
        myGen,
        {
          revokedNotice: false,
          levelRestartNotice: true,
        },
        { allowPutNotFoundRecovery: true, allowRevokedRestart: false },
      );
      return;
    } catch (parentErr) {
      if (myGen !== generation) {
        return;
      }
      if (!(parentErr instanceof ApiClientError && parentErr.status === 404)) {
        await handleContextError(parentErr, myGen, {
          labels: labelsBefore,
          levelRestartNotice: true,
          allowRevokedRestart: true,
          retryOp: () => restartRootOptions(false, true),
        });
        return;
      }
      // Fall through once to root options({})
    }
  }

  // Single fallback to options({}) (loop guard: max 1 fallback attempt)
  try {
    const rootRes = await contextApi.getOptions({});
    if (myGen !== generation) {
      return;
    }
    await applyOptionsResponse(
      rootRes,
      {},
      myGen,
      {
        revokedNotice: false,
        levelRestartNotice: true,
      },
      { allowPutNotFoundRecovery: false, allowRevokedRestart: false },
    );
  } catch (rootErr) {
    if (myGen !== generation) {
      return;
    }
    if (isAuthEndedError(rootErr)) {
      contextManager.resetContextState();
      return;
    }
    lastFailedOp = () => restartRootOptions(false, true);
    setSnapshot({
      status: 'error',
      selection: null,
      labels: {},
      currentStep: snapshot.currentStep,
      revokedNotice: false,
      levelRestartNotice: true,
      error: mapContextError(rootErr, { forceRetryable: true }),
    });
  }
}

async function handleContextError(
  err: unknown,
  myGen: number,
  opts: {
    readonly labels: ContextLabels;
    readonly retryOp: () => Promise<void>;
    readonly onNotFound?: () => Promise<void>;
    readonly allowRevokedRestart?: boolean;
    readonly levelRestartNotice?: boolean;
  },
): Promise<void> {
  if (myGen !== generation) {
    return;
  }

  if (isAuthEndedError(err)) {
    contextManager.resetContextState();
    return;
  }

  if (err instanceof ApiClientError) {
    if (err.status === 403 && err.code === 'CONTEXT_REVOKED') {
      if (opts.allowRevokedRestart !== false) {
        await restartRootOptions(true, false, { existingGen: myGen });
        return;
      }
      lastFailedOp = opts.retryOp;
      setSnapshot({
        status: 'error',
        selection: null,
        labels: opts.labels,
        currentStep: snapshot.currentStep,
        revokedNotice: true,
        levelRestartNotice: opts.levelRestartNotice ?? false,
        error: mapContextError(err, { forceRetryable: true }),
      });
      return;
    }

    if (err.status === 403 && err.code === 'CONTEXT_NO_ACCESS') {
      lastFailedOp = null;
      setSnapshot({
        status: 'no_access',
        selection: null,
        labels: {},
        currentStep: null,
        revokedNotice: false,
        levelRestartNotice: false,
        error: null,
      });
      return;
    }

    if ((err.status === 404 || err.code === 'NOT_FOUND') && opts.onNotFound) {
      await opts.onNotFound();
      return;
    }
  }

  lastFailedOp = opts.retryOp;
  setSnapshot({
    status: 'error',
    selection: null,
    labels: opts.labels,
    currentStep: snapshot.currentStep,
    revokedNotice: false,
    levelRestartNotice: opts.levelRestartNotice ?? false,
    error: mapContextError(err),
  });
}

export const contextManager = {
  getSnapshot(): ContextSnapshot {
    return snapshot;
  },

  subscribe(listener: ContextListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  resetContextState(): void {
    generation += 1;
    activeSid = undefined;
    inFlightLoad = null;
    inFlightSelect = null;
    inFlightSwitch = null;
    inFlightRetry = null;
    lastFailedOp = null;
    setSnapshot(INITIAL_SNAPSHOT);
  },

  async loadInitialContext(sid?: string): Promise<void> {
    if (sid !== activeSid) {
      generation += 1;
      inFlightLoad = null;
      inFlightSelect = null;
      inFlightSwitch = null;
      inFlightRetry = null;
      lastFailedOp = null;
      activeSid = sid;
      setSnapshot({
        ...INITIAL_SNAPSHOT,
        status: 'loading',
      });
    } else if (inFlightLoad && inFlightLoad.generation === generation && inFlightLoad.sid === sid) {
      return inFlightLoad.promise;
    } else {
      generation += 1;
      lastFailedOp = null;
      setSnapshot({
        ...snapshot,
        status: 'loading',
        error: null,
      });
    }

    const myGen = generation;

    const loadPromise = (async () => {
      let isRootOptionsCall = false;
      try {
        const res = await contextApi.getContext();
        if (myGen !== generation) {
          return;
        }

        if (res.state === 'selected') {
          const sameSelection =
            snapshot.selection !== null &&
            snapshot.selection.company === res.company &&
            snapshot.selection.branch === res.branch &&
            snapshot.selection.outlet === res.outlet &&
            snapshot.selection.financial_year === res.financial_year;
          lastFailedOp = null;
          setSnapshot({
            status: 'selected',
            selection: {
              company: res.company,
              branch: res.branch,
              outlet: res.outlet,
              financial_year: res.financial_year,
            },
            labels: sameSelection ? snapshot.labels : {},
            currentStep: null,
            revokedNotice: false,
            levelRestartNotice: false,
            error: null,
          });
          return;
        }

        isRootOptionsCall = true;
        const optionsRes = await contextApi.getOptions({});
        if (myGen !== generation) {
          return;
        }

        await applyOptionsResponse(
          optionsRes,
          {},
          myGen,
          {
            revokedNotice: false,
            levelRestartNotice: false,
          },
          { allowPutNotFoundRecovery: true, allowRevokedRestart: true },
        );
      } catch (err) {
        if (myGen !== generation) {
          return;
        }
        await handleContextError(err, myGen, {
          labels: {},
          allowRevokedRestart: !isRootOptionsCall,
          retryOp: () => contextManager.loadInitialContext(sid),
        });
      }
    })();

    inFlightLoad = { sid, generation: myGen, promise: loadPromise };
    try {
      await loadPromise;
    } finally {
      if (inFlightLoad?.promise === loadPromise) {
        inFlightLoad = null;
      }
    }
  },

  async selectOption(level: SelectableContextLevel, id: string): Promise<void> {
    if (inFlightSelect) {
      return inFlightSelect;
    }
    if (inFlightSwitch) {
      return inFlightSwitch;
    }

    const prevStep = snapshot.currentStep;
    const prevLabels = snapshot.labels;
    const nextLabels = mergeLabelsForSelection(prevLabels, prevStep, level, id);
    const params = buildParamsForSelection(prevStep, level, id);
    const parentPrefix = buildParentPrefixParams(prevStep, level);

    generation += 1;
    inFlightLoad = null;
    const myGen = generation;
    lastFailedOp = null;

    setSnapshot({
      ...snapshot,
      status: 'loading',
      labels: nextLabels,
      revokedNotice: false,
      levelRestartNotice: false,
      error: null,
    });

    const selectPromise = (async () => {
      try {
        const res = await contextApi.getOptions(params);
        if (myGen !== generation) {
          return;
        }
        await applyOptionsResponse(
          res,
          nextLabels,
          myGen,
          {
            revokedNotice: false,
            levelRestartNotice: false,
          },
          { allowPutNotFoundRecovery: true, allowRevokedRestart: true },
        );
      } catch (err) {
        if (myGen !== generation) {
          return;
        }
        await handleContextError(err, myGen, {
          labels: nextLabels,
          allowRevokedRestart: true,
          retryOp: async () => {
            setSnapshot({
              ...snapshot,
              currentStep: prevStep,
              labels: prevLabels,
            });
            await contextManager.selectOption(level, id);
          },
          onNotFound: () =>
            recoverFromNotFound(parentPrefix, myGen, !hasAnyOptionParam(parentPrefix)),
        });
      }
    })();

    inFlightSelect = selectPromise;
    try {
      await selectPromise;
    } finally {
      if (inFlightSelect === selectPromise) {
        inFlightSelect = null;
      }
    }
  },

  async switchContext(): Promise<void> {
    if (inFlightSwitch) {
      return inFlightSwitch;
    }

    generation += 1;
    inFlightLoad = null;
    inFlightSelect = null;
    const myGen = generation;
    lastFailedOp = null;

    setSnapshot({
      status: 'loading',
      selection: null,
      labels: {},
      currentStep: null,
      revokedNotice: false,
      levelRestartNotice: false,
      error: null,
    });

    const switchPromise = (async () => {
      try {
        await contextApi.deleteContext();
        if (myGen !== generation) {
          return;
        }
        await restartRootOptions(false, false, { existingGen: myGen });
      } catch (err) {
        if (myGen !== generation) {
          return;
        }
        await handleContextError(err, myGen, {
          labels: {},
          allowRevokedRestart: true,
          retryOp: () => contextManager.switchContext(),
        });
      }
    })();

    inFlightSwitch = switchPromise;
    try {
      await switchPromise;
    } finally {
      if (inFlightSwitch === switchPromise) {
        inFlightSwitch = null;
      }
    }
  },

  async retry(): Promise<void> {
    if (inFlightRetry) {
      return inFlightRetry;
    }
    if (inFlightLoad) {
      return inFlightLoad.promise;
    }
    if (inFlightSelect) {
      return inFlightSelect;
    }
    if (inFlightSwitch) {
      return inFlightSwitch;
    }

    const op = lastFailedOp;
    const retryPromise = (async () => {
      if (!op) {
        await contextManager.loadInitialContext(activeSid);
        return;
      }
      await op();
    })();

    inFlightRetry = retryPromise;
    try {
      await retryPromise;
    } finally {
      if (inFlightRetry === retryPromise) {
        inFlightRetry = null;
      }
    }
  },

  async recoverFromContextProblem(code: string): Promise<void> {
    if (code === 'CONTEXT_REVOKED') {
      await restartRootOptions(true, false);
    } else if (code === 'CONTEXT_REQUIRED') {
      await restartRootOptions(false, false);
    } else if (code === 'CONTEXT_NO_ACCESS') {
      generation += 1;
      inFlightLoad = null;
      inFlightSelect = null;
      inFlightSwitch = null;
      inFlightRetry = null;
      lastFailedOp = null;
      setSnapshot({
        status: 'no_access',
        selection: null,
        labels: {},
        currentStep: null,
        revokedNotice: false,
        levelRestartNotice: false,
        error: null,
      });
    }
  },

  async contextAwareFetch(path: string, options: RequestInit = {}): Promise<Response> {
    const myGen = generation;
    let response: Response;
    try {
      response = await sessionManager.authorizedFetch(path, options);
    } catch (err) {
      if (myGen === generation && isAuthEndedError(err)) {
        contextManager.resetContextState();
      }
      throw err;
    }

    if (response.status === 401) {
      if (myGen === generation) {
        contextManager.resetContextState();
      }
      return response;
    }

    if (response.status === 403) {
      const requestId = response.headers.get('x-request-id')?.trim() || createRequestId();
      const problem = await parseProblemResponse(response, requestId);

      if (myGen === generation) {
        await contextManager.recoverFromContextProblem(problem.code);
      }
    }

    return response;
  },
};

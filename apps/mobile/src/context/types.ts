export type SelectableContextLevel = 'company' | 'branch' | 'outlet' | 'financial_year';

export type ContextLevel = SelectableContextLevel | 'complete';

export interface ContextSelection {
  readonly company: string;
  readonly branch: string;
  readonly outlet: string | null;
  readonly financial_year: string;
}

export interface PartialContextSelection {
  readonly company: string | null;
  readonly branch: string | null;
  readonly outlet: string | null;
  readonly financial_year: string | null;
}

export interface ContextEntityOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface FinancialYearOption {
  readonly id: string;
  readonly label: string;
  readonly start_date: string;
  readonly end_date: string;
}

export type ContextOptionItem = ContextEntityOption | FinancialYearOption;

export interface ContextOptionsParams {
  readonly company?: string | null;
  readonly branch?: string | null;
  readonly outlet?: string | null;
  readonly financial_year?: string | null;
}

export interface ContextOptionsResponse {
  readonly state: 'ok' | 'no_access';
  readonly level: ContextLevel;
  readonly selected: PartialContextSelection;
  readonly auto_selected: readonly SelectableContextLevel[];
  readonly skipped: readonly 'outlet'[];
  readonly options: readonly ContextOptionItem[];
}

export type ContextGetResponse =
  { readonly state: 'none' } | ({ readonly state: 'selected' } & ContextSelection);

export interface ContextLabels {
  readonly company?: string;
  readonly companyCode?: string;
  readonly branch?: string;
  readonly branchCode?: string;
  readonly outlet?: string;
  readonly outletCode?: string;
  readonly financial_year?: string;
}

export type ContextStatus =
  'idle' | 'loading' | 'needs_selection' | 'no_access' | 'selected' | 'error';

export interface MappedContextError {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly message: string;
  readonly requestId: string;
  readonly retryable: boolean;
}

export interface ContextSnapshot {
  readonly status: ContextStatus;
  readonly selection: ContextSelection | null;
  readonly labels: ContextLabels;
  readonly currentStep: ContextOptionsResponse | null;
  readonly revokedNotice: boolean;
  readonly levelRestartNotice: boolean;
  readonly error: MappedContextError | null;
}

export interface OrgContextValue extends ContextSnapshot {
  readonly managed: boolean;
  readonly loadInitialContext: (sid?: string) => Promise<void>;
  readonly selectOption: (level: SelectableContextLevel, id: string) => Promise<void>;
  readonly switchContext: () => Promise<void>;
  readonly retry: () => Promise<void>;
  readonly resetContextState: () => void;
  readonly contextAwareFetch: (path: string, options?: RequestInit) => Promise<Response>;
}

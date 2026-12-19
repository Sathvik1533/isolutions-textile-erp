export type OrgSetupErrorCode =
  'INVALID_WORKSPACE_CODE' | 'WORKSPACE_NOT_FOUND' | 'ORG_SETUP_UNAVAILABLE';

export class OrgSetupError extends Error {
  readonly code: OrgSetupErrorCode;

  constructor(code: OrgSetupErrorCode, message: string) {
    super(message);
    this.name = 'OrgSetupError';
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export interface OrganizationInfo {
  readonly workspaceCode: string;
  readonly displayName: string;
  readonly source: 'mock';
}

export interface OrganizationResolver {
  resolveWorkspaceCode(workspaceCode: string): Promise<OrganizationInfo>;
}

export interface OrganizationSetupService {
  getOrganization(): Promise<OrganizationInfo | null>;
  saveOrganization(workspaceCode: string): Promise<OrganizationInfo>;
  clearOrganization(): Promise<void>;
}

export interface OrgSetupContextValue {
  readonly managed: boolean;
  readonly isLoading: boolean;
  readonly organization: OrganizationInfo | null;
  readonly saveOrganization: (workspaceCode: string) => Promise<OrganizationInfo>;
  readonly clearOrganization: () => Promise<void>;
}

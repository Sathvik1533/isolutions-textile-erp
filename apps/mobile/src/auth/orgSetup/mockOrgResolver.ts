import { OrgSetupError, type OrganizationInfo, type OrganizationResolver } from './types';

const MAX_WORKSPACE_CODE_LENGTH = 64;

const INVALID_WORKSPACE_CODE_MESSAGE = 'Enter a valid workspace code.';
const WORKSPACE_NOT_FOUND_MESSAGE =
  "We couldn't find that workspace code. Check with your company administrator.";

const MOCK_ORGANIZATIONS: ReadonlyMap<string, string> = new Map([
  ['site-a', 'Surat & Textile Demo Org'],
  ['site-b', 'Synthetic Other Org'],
]);

export class MockOrganizationResolver implements OrganizationResolver {
  async resolveWorkspaceCode(workspaceCode: string): Promise<OrganizationInfo> {
    if (typeof workspaceCode !== 'string') {
      throw new OrgSetupError('INVALID_WORKSPACE_CODE', INVALID_WORKSPACE_CODE_MESSAGE);
    }

    const trimmed = workspaceCode.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_WORKSPACE_CODE_LENGTH) {
      throw new OrgSetupError('INVALID_WORKSPACE_CODE', INVALID_WORKSPACE_CODE_MESSAGE);
    }

    const displayName = MOCK_ORGANIZATIONS.get(trimmed);
    if (!displayName) {
      throw new OrgSetupError('WORKSPACE_NOT_FOUND', WORKSPACE_NOT_FOUND_MESSAGE);
    }

    return {
      workspaceCode: trimmed,
      displayName,
      source: 'mock',
    };
  }
}

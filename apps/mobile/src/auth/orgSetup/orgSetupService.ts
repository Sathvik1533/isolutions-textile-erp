import { MockOrganizationResolver } from './mockOrgResolver';
import { orgSetupStorage } from './orgSetupStorage';
import {
  OrgSetupError,
  type OrganizationInfo,
  type OrganizationResolver,
  type OrganizationSetupService,
} from './types';

const ORG_SETUP_UNAVAILABLE_MESSAGE =
  'Organization setup is temporarily unavailable. Please try again.';

function toOrgSetupError(err: unknown): OrgSetupError {
  if (err instanceof OrgSetupError) {
    return err;
  }
  return new OrgSetupError('ORG_SETUP_UNAVAILABLE', ORG_SETUP_UNAVAILABLE_MESSAGE);
}

export function createOrgSetupService(
  resolver: OrganizationResolver = new MockOrganizationResolver(),
): OrganizationSetupService {
  return {
    async getOrganization(): Promise<OrganizationInfo | null> {
      try {
        return await orgSetupStorage.readOrganization();
      } catch (err) {
        throw toOrgSetupError(err);
      }
    },

    async saveOrganization(workspaceCode: string): Promise<OrganizationInfo> {
      let resolved: OrganizationInfo;
      try {
        resolved = await resolver.resolveWorkspaceCode(workspaceCode);
      } catch (err) {
        throw toOrgSetupError(err);
      }

      try {
        await orgSetupStorage.writeOrganization(resolved);
      } catch (err) {
        throw toOrgSetupError(err);
      }

      return resolved;
    },

    async clearOrganization(): Promise<void> {
      try {
        await orgSetupStorage.clearOrganization();
      } catch (err) {
        throw toOrgSetupError(err);
      }
    },
  };
}

export const orgSetupService: OrganizationSetupService = createOrgSetupService();

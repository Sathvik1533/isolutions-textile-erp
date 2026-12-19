import * as SecureStore from 'expo-secure-store';

import type { OrganizationInfo } from './types';

export const ORG_SETUP_STORAGE_KEY = 'isolutions.org.setup.v1';

function isValidOrganizationInfo(value: unknown): value is OrganizationInfo {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const workspaceCodeValid =
    typeof candidate.workspaceCode === 'string' &&
    candidate.workspaceCode.trim().length > 0 &&
    candidate.workspaceCode.length <= 64;
  const displayNameValid =
    typeof candidate.displayName === 'string' && candidate.displayName.trim().length > 0;
  const sourceValid = candidate.source === 'mock';

  return workspaceCodeValid && displayNameValid && sourceValid;
}

export async function readOrganization(): Promise<OrganizationInfo | null> {
  const raw = await SecureStore.getItemAsync(ORG_SETUP_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidOrganizationInfo(parsed)) {
      return null;
    }
    return {
      workspaceCode: parsed.workspaceCode,
      displayName: parsed.displayName,
      source: parsed.source,
    };
  } catch {
    return null;
  }
}

export async function writeOrganization(organization: OrganizationInfo): Promise<void> {
  const envelope: OrganizationInfo = {
    workspaceCode: organization.workspaceCode,
    displayName: organization.displayName,
    source: organization.source,
  };
  await SecureStore.setItemAsync(ORG_SETUP_STORAGE_KEY, JSON.stringify(envelope), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearOrganization(): Promise<void> {
  await SecureStore.deleteItemAsync(ORG_SETUP_STORAGE_KEY);
}

export const orgSetupStorage = {
  readOrganization,
  writeOrganization,
  clearOrganization,
} as const;

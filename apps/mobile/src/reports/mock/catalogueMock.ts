import { DEFAULT_REPORT_CATALOGUE } from '../fixtures';
import type { ReportCatalogueResponse, ReportShortcutItem, ReportsApiResult } from '../types';
import {
  consumeNextError,
  currentSessionSid,
  getFavouritesMap,
  getManifestById,
  getPermissionEpoch,
  getRecentsMap,
  notFoundError,
  userCompanyKey,
} from './state';

const MAX_RECENTS = 10;

function toShortcutItems(ids: readonly string[]): ReportShortcutItem[] {
  const items: ReportShortcutItem[] = [];
  for (const id of ids) {
    const manifest = getManifestById(id);
    if (!manifest) {
      continue;
    }
    items.push({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      group_id: manifest.group.id,
    });
  }
  return items;
}

export async function mockGetCatalogue(): Promise<ReportsApiResult<ReportCatalogueResponse>> {
  const sid = currentSessionSid();
  consumeNextError('catalogue');
  const ucKey = userCompanyKey(sid);
  const favIds = getFavouritesMap().get(ucKey) ?? [];
  const recentIds = getRecentsMap().get(ucKey) ?? [];

  return {
    data: {
      groups: DEFAULT_REPORT_CATALOGUE.groups,
      favourites: toShortcutItems(favIds),
      recents: toShortcutItems(recentIds),
    },
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockStarFavourite(reportId: string): Promise<ReportsApiResult<void>> {
  const sid = currentSessionSid();
  consumeNextError('favourite');
  if (!reportId || !getManifestById(reportId)) {
    throw notFoundError(`Report ${reportId} not found`);
  }
  const ucKey = userCompanyKey(sid);
  const favs = getFavouritesMap();
  const list = favs.get(ucKey) ?? [];
  if (!list.includes(reportId)) {
    favs.set(ucKey, [...list, reportId]);
  }
  return {
    data: undefined,
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockUnstarFavourite(reportId: string): Promise<ReportsApiResult<void>> {
  const sid = currentSessionSid();
  consumeNextError('favourite');
  if (!reportId || reportId.trim().length === 0) {
    throw notFoundError('Invalid report id');
  }
  const ucKey = userCompanyKey(sid);
  const favs = getFavouritesMap();
  const list = favs.get(ucKey);
  if (list && list.includes(reportId)) {
    favs.set(
      ucKey,
      list.filter((id) => id !== reportId),
    );
  }
  return {
    data: undefined,
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockRecordOpened(reportId: string): Promise<ReportsApiResult<void>> {
  const sid = currentSessionSid();
  consumeNextError('opened');
  if (!reportId || !getManifestById(reportId)) {
    throw notFoundError(`Report ${reportId} not found`);
  }
  const ucKey = userCompanyKey(sid);
  const recents = getRecentsMap();
  const current = recents.get(ucKey) ?? [];
  const next = [reportId, ...current.filter((id) => id !== reportId)].slice(0, MAX_RECENTS);
  recents.set(ucKey, next);
  return {
    data: undefined,
    permissionEpoch: getPermissionEpoch(),
  };
}

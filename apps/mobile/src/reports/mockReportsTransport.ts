import {
  mockGetCatalogue,
  mockRecordOpened,
  mockStarFavourite,
  mockUnstarFavourite,
} from './mock/catalogueMock';
import { mockGetManifest, mockGetOptions } from './mock/manifestMock';
import { mockGetPreferences, mockPatchPreferences } from './mock/preferencesMock';
import { mockDrill, mockGroup, mockPage, mockSearch } from './mock/searchAndSnapshotMock';
import {
  resetMockReportsState,
  setManifestOverride,
  setNextError,
  setOptionsTruncatedOverride,
  setPermissionEpoch,
  setRowsOverride,
} from './mock/state';

export { resetMockReportsState };

export const mockReportsTransport = {
  resetState: resetMockReportsState,
  setNextError,
  setPermissionEpoch,
  setOptionsTruncatedOverride,
  setRowsOverride,
  setManifestOverride,

  getCatalogue: mockGetCatalogue,
  starFavourite: mockStarFavourite,
  unstarFavourite: mockUnstarFavourite,
  recordOpened: mockRecordOpened,

  getManifest: mockGetManifest,
  getOptions: mockGetOptions,

  search: mockSearch,
  page: mockPage,
  group: mockGroup,
  drill: mockDrill,

  getPreferences: mockGetPreferences,
  patchPreferences: mockPatchPreferences,
};

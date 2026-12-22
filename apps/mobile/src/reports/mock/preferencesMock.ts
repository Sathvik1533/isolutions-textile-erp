import { resolveGridFeatures } from '../searchState';
import type {
  ReportGridPreferencesEffective,
  ReportGridPreferencesPatchRequest,
  ReportGridPreferencesResponse,
  ReportGridPreferencesSaved,
  ReportManifest,
  ReportsApiResult,
} from '../types';
import {
  consumeNextError,
  currentSessionSid,
  getManifestById,
  getPermissionEpoch,
  getPreferencesMap,
  notFoundError,
  userCompanyKey,
  validationError,
} from './state';

const MIN_WIDTH = 40;
const MAX_WIDTH = 600;
const MAX_FROZEN = 3;
const ALLOWED_PATCH_KEYS = new Set(['order', 'widths', 'visibility', 'frozen', 'page_size']);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function resolvePreferences(
  manifest: ReportManifest,
  saved: ReportGridPreferencesSaved,
): ReportGridPreferencesResponse {
  const features = resolveGridFeatures(manifest.grid);
  const manifestColIds = manifest.columns.map((c) => c.id);
  const manifestColSet = new Set(manifestColIds);

  // Order
  let order: string[];
  if (features.reorder && saved.order) {
    const kept = saved.order.filter((id) => manifestColSet.has(id));
    const keptSet = new Set(kept);
    const appended = manifestColIds.filter((id) => !keptSet.has(id));
    order = [...kept, ...appended];
  } else {
    order = [...manifestColIds];
  }

  // Widths (whole-part replacement: columns omitted from saved.widths fall back to manifest default)
  const widths: Record<string, number | null> = {};
  for (const col of manifest.columns) {
    if (features.resize && saved.widths && col.id in saved.widths) {
      widths[col.id] = saved.widths[col.id];
    } else {
      widths[col.id] = col.width;
    }
  }

  // Visibility (whole-part replacement + fallback if manifest evolution leaves 0 visible columns)
  const defaultVisibility: Record<string, boolean> = {};
  const visibility: Record<string, boolean> = {};
  for (const col of manifest.columns) {
    defaultVisibility[col.id] = col.visible;
    if (features.hide_show && saved.visibility && col.id in saved.visibility) {
      visibility[col.id] = saved.visibility[col.id];
    } else {
      visibility[col.id] = col.visible;
    }
  }
  const hasAnyVisible = Object.values(visibility).some(Boolean);
  const effectiveVisibility = hasAnyVisible ? visibility : defaultVisibility;

  // Frozen
  const rawFrozen = features.freeze && saved.frozen !== undefined ? saved.frozen : 0;
  const frozen = Math.max(0, Math.min(rawFrozen, MAX_FROZEN, order.length));

  // Page size
  const page_size =
    features.page_size &&
    saved.page_size !== undefined &&
    manifest.grid.page_sizes.includes(saved.page_size)
      ? saved.page_size
      : manifest.grid.page_size;

  const effective: ReportGridPreferencesEffective = {
    order,
    widths,
    visibility: effectiveVisibility,
    frozen,
    page_size,
  };

  return {
    saved: { ...saved },
    effective,
    features,
  };
}

function prefStorageKey(sid: string, reportId: string): string {
  return `${userCompanyKey(sid)}::${reportId}`;
}

export async function mockGetPreferences(
  reportId: string,
): Promise<ReportsApiResult<ReportGridPreferencesResponse>> {
  const sid = currentSessionSid();
  consumeNextError('preferences');
  const manifest = getManifestById(reportId);
  if (!manifest) {
    throw notFoundError(`Report ${reportId} not found`);
  }
  const saved = getPreferencesMap().get(prefStorageKey(sid, reportId)) ?? {};
  return {
    data: resolvePreferences(manifest, saved),
    permissionEpoch: getPermissionEpoch(),
  };
}

export async function mockPatchPreferences(
  reportId: string,
  body: ReportGridPreferencesPatchRequest,
): Promise<ReportsApiResult<ReportGridPreferencesResponse>> {
  const sid = currentSessionSid();
  consumeNextError('preferences');
  const manifest = getManifestById(reportId);
  if (!manifest) {
    throw notFoundError(`Report ${reportId} not found`);
  }

  if (!isPlainObject(body)) {
    throw validationError('invalid preferences patch body');
  }
  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw validationError('empty preferences patch');
  }
  for (const key of keys) {
    if (!ALLOWED_PATCH_KEYS.has(key)) {
      throw validationError(`unknown preference key: ${key}`);
    }
  }

  const features = resolveGridFeatures(manifest.grid);
  const manifestColIds = manifest.columns.map((c) => c.id);
  const manifestColSet = new Set(manifestColIds);

  const key = prefStorageKey(sid, reportId);
  const prevSaved = getPreferencesMap().get(key) ?? {};
  const nextSaved: {
    order?: readonly string[];
    widths?: Readonly<Record<string, number>>;
    visibility?: Readonly<Record<string, boolean>>;
    frozen?: number;
    page_size?: number;
  } = { ...prevSaved };

  if ('order' in body) {
    if (!features.reorder) {
      throw validationError('reorder feature is disabled');
    }
    if (body.order === null) {
      delete nextSaved.order;
    } else {
      if (!Array.isArray(body.order) || body.order.length !== manifestColIds.length) {
        throw validationError('order must contain every manifest column');
      }
      const seen = new Set<string>();
      for (const colId of body.order) {
        if (typeof colId !== 'string' || !manifestColSet.has(colId) || seen.has(colId)) {
          throw validationError('invalid order column list');
        }
        seen.add(colId);
      }
      nextSaved.order = [...body.order];
    }
  }

  if ('widths' in body) {
    if (!features.resize) {
      throw validationError('resize feature is disabled');
    }
    if (body.widths === null) {
      delete nextSaved.widths;
    } else {
      if (!isPlainObject(body.widths)) {
        throw validationError('widths must be an object');
      }
      const validatedWidths: Record<string, number> = {};
      for (const [colId, widthVal] of Object.entries(body.widths)) {
        if (!manifestColSet.has(colId)) {
          throw validationError(`unknown column in widths: ${colId}`);
        }
        if (
          typeof widthVal !== 'number' ||
          !Number.isInteger(widthVal) ||
          widthVal < MIN_WIDTH ||
          widthVal > MAX_WIDTH
        ) {
          throw validationError(`invalid width for ${colId}`);
        }
        validatedWidths[colId] = widthVal;
      }
      nextSaved.widths = validatedWidths;
    }
  }

  if ('visibility' in body) {
    if (!features.hide_show) {
      throw validationError('hide_show feature is disabled');
    }
    if (body.visibility === null) {
      delete nextSaved.visibility;
    } else {
      if (!isPlainObject(body.visibility)) {
        throw validationError('visibility must be an object');
      }
      const validatedVis: Record<string, boolean> = {};
      for (const [colId, visVal] of Object.entries(body.visibility)) {
        if (!manifestColSet.has(colId)) {
          throw validationError(`unknown column in visibility: ${colId}`);
        }
        if (typeof visVal !== 'boolean') {
          throw validationError(`invalid visibility value for ${colId}`);
        }
        validatedVis[colId] = visVal;
      }
      const anyVisibleAfterMerge = manifest.columns.some((c) =>
        c.id in validatedVis ? validatedVis[c.id] : c.visible,
      );
      if (!anyVisibleAfterMerge) {
        throw validationError('at least one column must remain visible');
      }
      nextSaved.visibility = validatedVis;
    }
  }

  if ('frozen' in body) {
    if (!features.freeze) {
      throw validationError('freeze feature is disabled');
    }
    if (body.frozen === null) {
      delete nextSaved.frozen;
    } else {
      if (
        typeof body.frozen !== 'number' ||
        !Number.isInteger(body.frozen) ||
        body.frozen < 0 ||
        body.frozen > MAX_FROZEN
      ) {
        throw validationError('frozen must be an integer between 0 and 3');
      }
      nextSaved.frozen = body.frozen;
    }
  }

  if ('page_size' in body) {
    if (!features.page_size) {
      throw validationError('page_size feature is disabled');
    }
    if (body.page_size === null) {
      delete nextSaved.page_size;
    } else {
      if (
        typeof body.page_size !== 'number' ||
        !Number.isInteger(body.page_size) ||
        !manifest.grid.page_sizes.includes(body.page_size)
      ) {
        throw validationError('invalid page_size');
      }
      nextSaved.page_size = body.page_size;
    }
  }

  const prefsMap = getPreferencesMap();
  if (Object.keys(nextSaved).length === 0) {
    prefsMap.delete(key);
  } else {
    prefsMap.set(key, nextSaved);
  }

  return {
    data: resolvePreferences(manifest, nextSaved),
    permissionEpoch: getPermissionEpoch(),
  };
}

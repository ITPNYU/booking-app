/**
 * Merge an admin content patch onto a tenant schema.
 *
 * Which paths are writable comes from the tenant's `adminFields` list. A
 * stored path allows that value and everything under it. `adminFields` and
 * `tenantId` are never writable here. Identity keys (`id`, `resourceId`) may
 * appear on array items so an existing item can be found; they are not
 * written unless their own path is granted. An option `value` is sent the
 * same way, so a deleted or reordered option keeps its stored value. A
 * resources save names the room
 * ids the page loaded. Rooms added after that load are kept. A room the page
 * removed is deleted. If the page still shows a room the server no longer
 * has, the save is rejected.
 */

import {
  defaultAdminFields,
  type AdminField,
} from "@/lib/tenant/defaultAdminFields";

export type { AdminField };

export type AdminContentResult =
  | { ok: true; document: Record<string, unknown> }
  | { ok: false; error: string };

const LOCKED_PATHS = ["adminFields", "tenantId"];

function isPlain(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item)) as T;
  }
  if (isPlain(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        continue;
      }
      out[key] = cloneValue(value[key]);
    }
    return out as T;
  }
  return value;
}

export function normalizeAdminPath(path: string): string {
  return path.replace(/\[\d+\]/g, "");
}

function isLockedPath(path: string): boolean {
  const normalized = normalizeAdminPath(path);
  return LOCKED_PATHS.some(
    (locked) => normalized === locked || normalized.startsWith(`${locked}.`),
  );
}

/**
 * Room fields an admin customization save must not change. They stay on the
 * stored room. `staffingServices` and `staffingSections` are the old room
 * fields; current staffing lives under `services.staffing`.
 */
export function isHiddenAdminPath(path: string): boolean {
  const normalized = normalizeAdminPath(path);
  if (
    /(^|\.)(calendarId|calendarIdProd|defaultValue|staffingServices|staffingSections)$/.test(
      normalized,
    )
  ) {
    return true;
  }
  if (/(^|\.)chartField($|\.)/.test(normalized)) return true;
  if (/\.services\.[^.]+\.label$/.test(normalized)) return true;
  if (/\.options\.value$/.test(normalized)) return true;
  return false;
}

function preservesHiddenFields(path: string): boolean {
  const normalized = normalizeAdminPath(path);
  return normalized === "resources" || normalized.startsWith("resources.");
}

/** True when a grant equals `path` or is a prefix of it. */
export function adminGrantCovers(
  grants: readonly { path: string }[],
  path: string,
): boolean {
  if (isLockedPath(path) || isHiddenAdminPath(path)) return false;
  const normalized = normalizeAdminPath(path);
  return grants.some((grant) => {
    const granted = grant.path;
    return granted === normalized || normalized.startsWith(`${granted}.`);
  });
}

/** True when `path` itself is granted or a granted path sits under it. */
export function adminGrantReaches(
  grants: readonly { path: string }[],
  path: string,
): boolean {
  if (isLockedPath(path) || isHiddenAdminPath(path)) return false;
  const normalized = normalizeAdminPath(path);
  return grants.some((grant) => {
    const granted = grant.path;
    return (
      granted === normalized ||
      normalized.startsWith(`${granted}.`) ||
      granted.startsWith(`${normalized}.`)
    );
  });
}

function grantGoesDeeper(
  grants: readonly { path: string }[],
  path: string,
): boolean {
  const prefix = `${normalizeAdminPath(path)}.`;
  return grants.some((grant) => grant.path.startsWith(prefix));
}

export function adminFieldDescription(
  grants: readonly AdminField[],
  path: string,
): string | undefined {
  const normalized = normalizeAdminPath(path);
  return grants.find((grant) => grant.path === normalized)?.description;
}

export function adminFieldRoots(grants: readonly { path: string }[]): string[] {
  const roots: string[] = [];
  for (const grant of grants) {
    const root = grant.path.split(".")[0];
    if (!root || isLockedPath(root) || roots.includes(root)) continue;
    roots.push(root);
  }
  return roots;
}

/** Stored list, or the initial list when the document has never saved one. */
export function resolveAdminFields(raw: Record<string, unknown> | null | undefined): AdminField[] {
  if (!raw || !Object.prototype.hasOwnProperty.call(raw, "adminFields")) {
    return defaultAdminFields();
  }
  if (!Array.isArray(raw.adminFields)) return defaultAdminFields();
  return raw.adminFields.flatMap((entry) => {
    if (!isPlain(entry) || typeof entry.path !== "string" || !entry.path) return [];
    const field: AdminField = { path: entry.path };
    if (typeof entry.description === "string") field.description = entry.description;
    return [field];
  });
}

function joinPath(parent: string, key: string): string {
  if (/^\d+$/.test(key)) return `${parent}[${key}]`;
  return parent ? `${parent}.${key}` : key;
}

function findByKey(
  items: unknown[],
  idKey: string,
  id: string,
): { item: Record<string, unknown> } | "missing" | "duplicate" {
  const matches: Record<string, unknown>[] = [];
  for (const item of items) {
    if (!isPlain(item)) continue;
    const raw = item[idKey];
    const value = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : null;
    if (value === id) matches.push(item);
  }
  if (matches.length === 0) return "missing";
  if (matches.length > 1) return "duplicate";
  return { item: matches[0] };
}

function itemIdentity(
  item: Record<string, unknown>,
): { key: "id" | "resourceId"; value: string } | null {
  if (typeof item.id === "string" && item.id) return { key: "id", value: item.id };
  if (typeof item.resourceId === "string" && item.resourceId) {
    return { key: "resourceId", value: item.resourceId };
  }
  return null;
}

function applyChild(
  parent: Record<string, unknown>,
  key: string,
  patchValue: unknown,
  path: string,
  grants: readonly { path: string }[],
): string | null {
  if (key === "__proto__" || key === "constructor" || key === "prototype") {
    return `${normalizeAdminPath(path)} is not editable`;
  }
  if (isLockedPath(path)) return `${normalizeAdminPath(path)} is not editable`;
  const fully = adminGrantCovers(grants, path);
  const deeper = grantGoesDeeper(grants, path);
  if (!fully && !deeper) return `${normalizeAdminPath(path)} is not editable`;

  if (fully && !deeper) {
    if (
      preservesHiddenFields(path) &&
      (Array.isArray(patchValue) || isPlain(patchValue))
    ) {
      return mergePreservingHidden(parent, key, patchValue, path, grants);
    }
    parent[key] = cloneValue(patchValue);
    return null;
  }

  if (Array.isArray(patchValue)) {
    if (!Array.isArray(parent[key])) return `${normalizeAdminPath(path)} does not exist`;
    return applyPartialArray(parent[key] as unknown[], patchValue, path, grants);
  }

  if (!isPlain(patchValue)) return `${normalizeAdminPath(path)} is not editable`;

  if (!Object.prototype.hasOwnProperty.call(parent, key) || parent[key] === undefined) {
    parent[key] = {};
  }
  if (!isPlain(parent[key])) return `${normalizeAdminPath(path)} is not editable`;
  const target = parent[key];
  for (const child of Object.keys(patchValue)) {
    if (
      (child === "id" || child === "resourceId") &&
      !adminGrantCovers(grants, joinPath(path, child))
    ) {
      continue;
    }
    const error = applyChild(
      target,
      child,
      patchValue[child],
      joinPath(path, child),
      grants,
    );
    if (error) return error;
  }
  return null;
}

function mergeObjectArray(
  stored: unknown[],
  patch: unknown[],
  path: string,
  grants: readonly { path: string }[],
): { items: unknown[] } | { error: string } {
  const next: unknown[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < patch.length; index += 1) {
    const item = patch[index];
    const itemPath = `${path}[${index}]`;
    if (!isPlain(item)) {
      next.push(cloneValue(item));
      continue;
    }
    const identity =
      itemIdentity(item) ??
      (typeof item.value === "string" && item.value
        ? { key: "value" as const, value: item.value }
        : null);
    // A blank id or resourceId is a new row. Index matching is only for rows
    // that omit identity entirely, such as an option whose value is hidden.
    const blankIdentity = identity == null && ("id" in item || "resourceId" in item);
    let base: Record<string, unknown> = {};
    if (identity) {
      const seenKey = `${identity.key}:${identity.value}`;
      if (seen.has(seenKey)) {
        return {
          error: `${normalizeAdminPath(path)} ${identity.key} "${identity.value}" is duplicated`,
        };
      }
      seen.add(seenKey);
      const found = findByKey(stored, identity.key, identity.value);
      if (found === "duplicate") {
        return {
          error: `${normalizeAdminPath(path)} ${identity.key} "${identity.value}" is duplicated`,
        };
      }
      if (found !== "missing") base = cloneValue(found.item);
    } else if (!blankIdentity) {
      const storedItem = stored[index];
      if (isPlain(storedItem)) base = cloneValue(storedItem);
    }
    for (const child of Object.keys(item)) {
      if (child === "__proto__" || child === "constructor" || child === "prototype") {
        return { error: `${normalizeAdminPath(itemPath)}.${child} is not editable` };
      }
      const childPath = `${itemPath}.${child}`;
      if (isHiddenAdminPath(childPath)) continue;
      const error = applyChild(base, child, item[child], childPath, grants);
      if (error) return { error };
    }
    next.push(base);
  }
  return { items: next };
}

function mergePreservingHidden(
  parent: Record<string, unknown>,
  key: string,
  patchValue: unknown,
  path: string,
  grants: readonly { path: string }[],
): string | null {
  if (Array.isArray(patchValue)) {
    const stored = Array.isArray(parent[key]) ? (parent[key] as unknown[]) : [];
    if (patchValue.every((item) => !isPlain(item))) {
      parent[key] = cloneValue(patchValue);
      return null;
    }
    const merged = mergeObjectArray(stored, patchValue, path, grants);
    if ("error" in merged) return merged.error;
    parent[key] = merged.items;
    return null;
  }
  if (!isPlain(patchValue)) {
    parent[key] = cloneValue(patchValue);
    return null;
  }
  const current = parent[key];
  const target: Record<string, unknown> = isPlain(current) ? current : {};
  if (target !== current) parent[key] = target;
  for (const child of Object.keys(patchValue)) {
    if (child === "__proto__" || child === "constructor" || child === "prototype") {
      return `${normalizeAdminPath(path)}.${child} is not editable`;
    }
    const childPath = joinPath(path, child);
    if (isHiddenAdminPath(childPath)) continue;
    const error = applyChild(target, child, patchValue[child], childPath, grants);
    if (error) return error;
  }
  return null;
}

function applyPartialArray(
  target: unknown[],
  patch: unknown[],
  path: string,
  grants: readonly { path: string }[],
): string | null {
  const seen = new Set<string>();
  for (let index = 0; index < patch.length; index += 1) {
    const item = patch[index];
    const itemPath = `${path}[${index}]`;
    if (!isPlain(item)) return `${itemPath} must be an object`;
    const identity = itemIdentity(item);
    if (!identity) return `${normalizeAdminPath(path)} id is required`;
    if (seen.has(`${identity.key}:${identity.value}`)) {
      return `${normalizeAdminPath(path)} ${identity.key} "${identity.value}" is duplicated`;
    }
    seen.add(`${identity.key}:${identity.value}`);
    const found = findByKey(target, identity.key, identity.value);
    if (found === "missing") {
      return `${normalizeAdminPath(path)} ${identity.key} "${identity.value}" does not exist`;
    }
    if (found === "duplicate") {
      return `${normalizeAdminPath(path)} ${identity.key} "${identity.value}" is duplicated`;
    }
    for (const key of Object.keys(item)) {
      if (
        (key === "id" || key === "resourceId") &&
        !adminGrantCovers(grants, joinPath(path, key))
      ) {
        continue;
      }
      const error = applyChild(found.item, key, item[key], `${itemPath}.${key}`, grants);
      if (error) return error;
    }
  }
  return null;
}

function resourceIdentity(resource: Record<string, unknown>): string | null {
  if (typeof resource.resourceId === "string" && resource.resourceId.trim()) {
    return resource.resourceId;
  }
  if (typeof resource.resourceId === "number" && Number.isFinite(resource.resourceId)) {
    return String(resource.resourceId);
  }
  if (typeof resource.roomId === "string" && resource.roomId.trim()) {
    return resource.roomId;
  }
  if (typeof resource.roomId === "number" && Number.isFinite(resource.roomId)) {
    return String(resource.roomId);
  }
  return null;
}

function findResource(
  resources: unknown[],
  id: string,
): { index: number; item: Record<string, unknown> } | "missing" | "duplicate" {
  const matches: { index: number; item: Record<string, unknown> }[] = [];
  resources.forEach((item, index) => {
    if (!isPlain(item)) return;
    if (resourceIdentity(item) === id) matches.push({ index, item });
  });
  if (matches.length === 0) return "missing";
  if (matches.length > 1) return "duplicate";
  return matches[0];
}

/**
 * Copy content lists the form can edit when the stored document still relies
 * on code defaults. A stored alerts or attestations array replaces defaults
 * wholesale, so the full list has to be present before one item is edited.
 * Legacy string[] services are replaced with the coerced object only for
 * rooms the patch actually edits.
 */
export function contentEditBase(
  raw: Record<string, unknown>,
  coerced: Record<string, unknown>,
  patch: unknown,
): Record<string, unknown> {
  const base = cloneValue(raw);
  if (!isPlain(patch)) return base;

  const formPatch = patch.form;
  if (isPlain(formPatch) && Array.isArray(formPatch.alerts)) {
    const rawForm = raw.form;
    const rawAlerts = isPlain(rawForm) ? rawForm.alerts : undefined;
    const coercedForm = coerced.form;
    const coercedAlerts = isPlain(coercedForm) ? coercedForm.alerts : undefined;
    if (!Array.isArray(rawAlerts) && Array.isArray(coercedAlerts)) {
      if (!isPlain(base.form)) base.form = {};
      if (isPlain(base.form)) {
        base.form.alerts = cloneValue(coercedAlerts);
      }
    }
  }

  if (Array.isArray(patch.attestations) && !Array.isArray(raw.attestations)) {
    if (Array.isArray(coerced.attestations)) {
      base.attestations = cloneValue(coerced.attestations);
    }
  }

  if (
    Array.isArray(patch.resources) &&
    Array.isArray(base.resources) &&
    Array.isArray(coerced.resources)
  ) {
    for (const item of patch.resources) {
      if (!isPlain(item) || typeof item.resourceId !== "string") continue;
      if (!isPlain(item.services)) continue;
      const rawMatch = findResource(base.resources, item.resourceId);
      const coercedMatch = findResource(coerced.resources, item.resourceId);
      if (rawMatch === "missing" || rawMatch === "duplicate") continue;
      if (coercedMatch === "missing" || coercedMatch === "duplicate") continue;
      if (!isPlain(rawMatch.item.services) && isPlain(coercedMatch.item.services)) {
        rawMatch.item.services = cloneValue(coercedMatch.item.services);
      }
    }
  }

  return base;
}

function pruneValue(
  value: unknown,
  path: string,
  grants: readonly { path: string }[],
): unknown | undefined {
  if (isLockedPath(path) || isHiddenAdminPath(path)) return undefined;
  const fully = adminGrantCovers(grants, path);
  const deeper = grantGoesDeeper(grants, path);
  if (!fully && !deeper) return undefined;
  const structured = Array.isArray(value) || isPlain(value);
  if (fully && !deeper && !(preservesHiddenFields(path) && structured)) {
    return cloneValue(value);
  }

  if (Array.isArray(value)) {
    const items = value.flatMap((item, index) => {
      const pruned = pruneValue(item, `${path}[${index}]`, grants);
      if (!isPlain(item) || !isPlain(pruned)) return pruned === undefined ? [] : [pruned];
      const identity = itemIdentity(item);
      if (identity && !(identity.key in pruned)) {
        pruned[identity.key] = identity.value;
      }
      // Option value is hidden from the form, and it is the row address.
      // Sending it keeps a label on the same value after a delete or reorder.
      if (
        typeof item.value === "string" &&
        item.value &&
        !("value" in pruned) &&
        isHiddenAdminPath(`${path}.value`)
      ) {
        pruned.value = item.value;
      }
      const keys = Object.keys(pruned).filter(
        (key) => key !== "id" && key !== "resourceId" && key !== "value",
      );
      return keys.length > 0 ? [pruned] : [];
    });
    return items;
  }

  if (isPlain(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        continue;
      }
      const child = pruneValue(value[key], joinPath(path, key), grants);
      if (child !== undefined) out[key] = child;
    }
    return out;
  }

  return undefined;
}

/** The patch the admin form saves: granted values from the current draft. */
export function buildAdminContentPatch(
  draft: Record<string, unknown>,
  grants: readonly { path: string }[],
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const root of adminFieldRoots(grants)) {
    if (!(root in draft)) continue;
    const pruned = pruneValue(draft[root], root, grants);
    if (pruned !== undefined) patch[root] = pruned;
  }
  return patch;
}

function resourceIds(resources: unknown[]): string[] {
  return resources.flatMap((item) => {
    if (!isPlain(item)) return [];
    const id = resourceIdentity(item);
    return id ? [id] : [];
  });
}

/**
 * The page sends the room ids it loaded. A stored room outside that set was
 * added later and stays. A loaded id missing from the patch was removed on
 * the page. A loaded id missing from storage was removed on the server, and
 * saving would recreate the room without its calendar id.
 */
function reconcileLoadedResources(
  storedResources: unknown[],
  mergedResources: unknown[],
  patchResources: unknown[],
  loadedResourceIds: readonly string[],
): { items: unknown[] } | { error: string } {
  const loaded = new Set(loadedResourceIds);
  const storedById = new Map<string, Record<string, unknown>>();
  for (const item of storedResources) {
    if (!isPlain(item)) continue;
    const id = resourceIdentity(item);
    if (id) storedById.set(id, item);
  }
  const mergedById = new Map<string, unknown>();
  for (const item of mergedResources) {
    if (!isPlain(item)) continue;
    const id = resourceIdentity(item);
    if (id) mergedById.set(id, item);
  }
  const patchIds = new Set(resourceIds(patchResources));

  for (const id of patchIds) {
    if (loaded.has(id) && !storedById.has(id)) {
      return {
        error: `resources resourceId "${id}" was removed. Refresh the page and save again.`,
      };
    }
  }

  const next: unknown[] = [];
  const placed = new Set<string>();
  for (const item of storedResources) {
    if (!isPlain(item)) {
      next.push(cloneValue(item));
      continue;
    }
    const id = resourceIdentity(item);
    if (!id) {
      next.push(cloneValue(item));
      continue;
    }
    if (patchIds.has(id)) {
      next.push(mergedById.get(id) ?? cloneValue(item));
      placed.add(id);
      continue;
    }
    if (loaded.has(id)) continue;
    next.push(cloneValue(item));
    placed.add(id);
  }
  for (const item of mergedResources) {
    if (!isPlain(item)) continue;
    const id = resourceIdentity(item);
    if (!id || placed.has(id)) continue;
    next.push(item);
  }
  return { items: next };
}

export type AdminContentRequest =
  | { ok: true; patch: Record<string, unknown>; loadedResourceIds?: string[] }
  | { ok: false; error: string };

/** Pull `loadedResourceIds` off a content request so it is not saved as schema. */
export function splitAdminContentRequest(body: unknown): AdminContentRequest {
  if (!isPlain(body)) return { ok: false, error: "Content must be a plain object" };
  const loadedResourceIds = body.loadedResourceIds;
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    if (key === "loadedResourceIds") continue;
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      return { ok: false, error: `${key} is not editable` };
    }
    patch[key] = body[key];
  }
  if (loadedResourceIds === undefined) {
    if (Array.isArray(patch.resources)) {
      return { ok: false, error: "Refresh the page and save again." };
    }
    return { ok: true, patch };
  }
  if (
    !Array.isArray(loadedResourceIds) ||
    loadedResourceIds.some((id) => typeof id !== "string")
  ) {
    return { ok: false, error: "Refresh the page and save again." };
  }
  return {
    ok: true,
    patch,
    loadedResourceIds: loadedResourceIds.map((id) => id.trim()).filter(Boolean),
  };
}

/** Apply an admin content patch onto a copy of `stored`. */
export function applyAdminSchemaContent(
  stored: Record<string, unknown>,
  patch: unknown,
  grants: readonly { path: string }[] = defaultAdminFields(),
  options?: { loadedResourceIds?: readonly string[] },
): AdminContentResult {
  if (!isPlain(patch)) {
    return { ok: false, error: "Content must be a plain object" };
  }

  const document = cloneValue(stored);
  for (const key of Object.keys(patch)) {
    const error = applyChild(document, key, patch[key], key, grants);
    if (error) return { ok: false, error };
  }
  if (options?.loadedResourceIds && Array.isArray(patch.resources)) {
    const storedResources = Array.isArray(stored.resources) ? stored.resources : [];
    const mergedResources = Array.isArray(document.resources) ? document.resources : [];
    const reconciled = reconcileLoadedResources(
      storedResources,
      mergedResources,
      patch.resources,
      options.loadedResourceIds,
    );
    if ("error" in reconciled) return { ok: false, error: reconciled.error };
    document.resources = reconciled.items;
  }
  return { ok: true, document };
}

export function isAdminContentFailure(
  result: AdminContentResult,
): result is { ok: false; error: string } {
  return result.ok === false;
}

export function isAdminContentRequestFailure(
  result: AdminContentRequest,
): result is { ok: false; error: string } {
  return result.ok === false;
}

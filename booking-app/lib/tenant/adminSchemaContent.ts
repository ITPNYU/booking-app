/**
 * Allowlisted merge for the tenant-admin Booking content form.
 *
 * The patch may name existing resources, attestations, alerts, service
 * options, and staffing sections so the edit can find them. Those identity
 * keys are not written. Any other structural field (approval flow, calendar
 * ids, limits, flags) is rejected and nothing is applied.
 */

export const ADMIN_CONTEXT_LABEL_KEYS = [
  "user",
  "worker",
  "reviewer",
  "services",
  "admin",
] as const;

export const ADMIN_EMAIL_KEYS = [
  "requestedUser",
  "requestedNeedsApproval",
  "reviewedNeedsApproval",
  "approvedWalkIn",
  "approvedVIP",
  "checkedOut",
  "checkedIn",
  "declined",
  "canceled",
  "canceledLate",
  "noShow",
  "closed",
  "approvedUser",
  "reassignedUser",
  "reassignedPreviousUser",
] as const;

export const ADMIN_ALERT_SEVERITIES = [
  "success",
  "info",
  "warning",
  "error",
] as const;

export const ADMIN_CONTENT_SERVICE_KEYS = [
  "annex",
  "setup",
  "staffing",
  "furnishings",
  "equipment",
  "catering",
  "cleaning",
  "security",
  "auxiliarySpace",
] as const;

const PRODUCTION_SCHEDULE_KEYS = [
  "label",
  "description",
  "templateLink",
  "templateLinkText",
  "calendarBannerMessage",
] as const;

const SECTION_COPY_KEYS = [
  "label",
  "descriptionHtml",
  "detailsLabel",
  "detailsDescriptionHtml",
] as const;

const TOP_LEVEL_KEYS = [
  "tenant",
  "resourceName",
  "policy",
  "attestations",
  "form",
  "calendarConfig",
  "emailNotifications",
  "resources",
] as const;

export type AdminContentResult =
  | { ok: true; document: Record<string, unknown> }
  | { ok: false; error: string };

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
      out[key] = cloneValue(value[key]);
    }
    return out as T;
  }
  return value;
}

function includes(list: readonly string[], key: string): boolean {
  return list.includes(key);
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

function findById(
  items: unknown[],
  idKey: string,
  id: string,
): { index: number; item: Record<string, unknown> } | "missing" | "duplicate" {
  const matches: { index: number; item: Record<string, unknown> }[] = [];
  items.forEach((item, index) => {
    if (!isPlain(item)) return;
    const raw = item[idKey];
    const value =
      typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : null;
    if (value === id) matches.push({ index, item });
  });
  if (matches.length === 0) return "missing";
  if (matches.length > 1) return "duplicate";
  return matches[0];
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

function assignStrings(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
  keys: readonly string[],
  path: string,
): string | null {
  for (const key of Object.keys(patch)) {
    if (!includes(keys, key)) return `${path}.${key} is not editable`;
    if (typeof patch[key] !== "string") return `${path}.${key} must be a string`;
    target[key] = patch[key];
  }
  return null;
}

/** The nested object, or an error string when the stored value is not an object. */
function ensureObject(
  parent: Record<string, unknown>,
  key: string,
  path: string,
): Record<string, unknown> | string {
  if (!Object.prototype.hasOwnProperty.call(parent, key) || parent[key] === undefined) {
    const created: Record<string, unknown> = {};
    parent[key] = created;
    return created;
  }
  if (!isPlain(parent[key])) {
    return `${path} is not editable`;
  }
  return parent[key];
}

export function isAdminContentFailure(
  result: AdminContentResult,
): result is { ok: false; error: string } {
  return result.ok === false;
}

function applyChartField(
  target: Record<string, unknown>,
  patch: unknown,
  path: string,
): string | null {
  if (!isPlain(patch)) return `${path} must be an object`;
  if (Object.keys(patch).length === 0) return null;
  if (!isPlain(target.chartField)) {
    return `${path} cannot be added`;
  }
  return assignStrings(
    target.chartField,
    patch,
    ["label", "descriptionHtml"],
    path,
  );
}

function applyOptions(
  target: Record<string, unknown>,
  patch: unknown,
  path: string,
): string | null {
  if (!Array.isArray(patch)) return `${path} must be an array`;
  if (patch.length === 0) return null;
  if (!Array.isArray(target.options)) return `${path} does not exist`;

  const seen = new Set<string>();
  for (let index = 0; index < patch.length; index += 1) {
    const item = patch[index];
    const itemPath = `${path}[${index}]`;
    if (!isPlain(item)) return `${itemPath} must be an object`;
    if (typeof item.value !== "string" || !item.value) {
      return `${itemPath}.value is required`;
    }
    if (seen.has(item.value)) return `${path} value "${item.value}" is duplicated`;
    seen.add(item.value);

    for (const key of Object.keys(item)) {
      if (!includes(["value", "label", "descriptionHtml", "chartField"], key)) {
        return `${itemPath}.${key} is not editable`;
      }
    }

    const found = findById(target.options, "value", item.value);
    if (found === "missing") return `${path} value "${item.value}" does not exist`;
    if (found === "duplicate") {
      return `${path} value "${item.value}" is duplicated`;
    }

    if ("label" in item) {
      if (typeof item.label !== "string") return `${itemPath}.label must be a string`;
      found.item.label = item.label;
    }
    if ("descriptionHtml" in item) {
      if (typeof item.descriptionHtml !== "string") {
        return `${itemPath}.descriptionHtml must be a string`;
      }
      found.item.descriptionHtml = item.descriptionHtml;
    }
    if ("chartField" in item) {
      const chartError = applyChartField(
        found.item,
        item.chartField,
        `${itemPath}.chartField`,
      );
      if (chartError) return chartError;
    }
  }
  return null;
}

function applyFormSection(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
  path: string,
): string | null {
  for (const key of Object.keys(patch)) {
    if (
      !includes(SECTION_COPY_KEYS, key) &&
      key !== "chartField" &&
      key !== "options"
    ) {
      return `${path}.${key} is not editable`;
    }
  }
  const copyPatch: Record<string, unknown> = {};
  for (const key of SECTION_COPY_KEYS) {
    if (key in patch) copyPatch[key] = patch[key];
  }
  const copyError = assignStrings(target, copyPatch, SECTION_COPY_KEYS, path);
  if (copyError) return copyError;
  if ("chartField" in patch) {
    const chartError = applyChartField(target, patch.chartField, `${path}.chartField`);
    if (chartError) return chartError;
  }
  if ("options" in patch) {
    const optionError = applyOptions(target, patch.options, `${path}.options`);
    if (optionError) return optionError;
  }
  return null;
}

function applyStaffing(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
  path: string,
): string | null {
  for (const key of Object.keys(patch)) {
    if (!includes(["label", "descriptionHtml", "sections"], key)) {
      return `${path}.${key} is not editable`;
    }
  }
  const copyError = assignStrings(
    target,
    {
      ...("label" in patch ? { label: patch.label } : {}),
      ...("descriptionHtml" in patch
        ? { descriptionHtml: patch.descriptionHtml }
        : {}),
    },
    ["label", "descriptionHtml"],
    path,
  );
  if (copyError) return copyError;
  if (!("sections" in patch)) return null;
  if (!isPlain(patch.sections)) return `${path}.sections must be an object`;
  const sectionKeys = Object.keys(patch.sections);
  if (sectionKeys.length === 0) return null;
  if (!isPlain(target.sections)) return `${path}.sections does not exist`;

  for (const sectionKey of sectionKeys) {
    const sectionPatch = patch.sections[sectionKey];
    const sectionPath = `${path}.sections.${sectionKey}`;
    if (!isPlain(sectionPatch)) return `${sectionPath} must be an object`;
    if (!isPlain(target.sections[sectionKey])) {
      return `${sectionPath} does not exist`;
    }
    for (const key of Object.keys(sectionPatch)) {
      if (!includes(["label", "descriptionHtml", "options"], key)) {
        return `${sectionPath}.${key} is not editable`;
      }
    }
    const sectionTarget = target.sections[sectionKey];
    const sectionCopy = assignStrings(
      sectionTarget,
      {
        ...("label" in sectionPatch ? { label: sectionPatch.label } : {}),
        ...("descriptionHtml" in sectionPatch
          ? { descriptionHtml: sectionPatch.descriptionHtml }
          : {}),
      },
      ["label", "descriptionHtml"],
      sectionPath,
    );
    if (sectionCopy) return sectionCopy;
    if ("options" in sectionPatch) {
      const optionError = applyOptions(
        sectionTarget,
        sectionPatch.options,
        `${sectionPath}.options`,
      );
      if (optionError) return optionError;
    }
  }
  return null;
}

function applyServices(
  resource: Record<string, unknown>,
  patch: unknown,
  path: string,
): string | null {
  if (!isPlain(patch)) return `${path} must be an object`;
  if (!isPlain(resource.services)) return `${path} is not editable`;
  for (const key of Object.keys(patch)) {
    const sectionPath = `${path}.${key}`;
    if (!includes(ADMIN_CONTENT_SERVICE_KEYS, key)) {
      return `${sectionPath} is not editable`;
    }
    if (!isPlain(resource.services[key])) return `${sectionPath} does not exist`;
    const sectionPatch = patch[key];
    if (!isPlain(sectionPatch)) return `${sectionPath} must be an object`;
    const sectionTarget = resource.services[key];
    const error =
      key === "staffing"
        ? applyStaffing(sectionTarget, sectionPatch, sectionPath)
        : applyFormSection(sectionTarget, sectionPatch, sectionPath);
    if (error) return error;
  }
  return null;
}

function applyResources(
  document: Record<string, unknown>,
  patch: unknown,
): string | null {
  if (!Array.isArray(patch)) return "resources must be an array";
  if (!Array.isArray(document.resources)) return "resources does not exist";
  const seen = new Set<string>();

  for (let index = 0; index < patch.length; index += 1) {
    const item = patch[index];
    const path = `resources[${index}]`;
    if (!isPlain(item)) return `${path} must be an object`;
    if (typeof item.resourceId !== "string" || !item.resourceId.trim()) {
      return `${path}.resourceId is required`;
    }
    if (seen.has(item.resourceId)) {
      return `resources resourceId "${item.resourceId}" is duplicated`;
    }
    seen.add(item.resourceId);

    for (const key of Object.keys(item)) {
      if (!includes(["resourceId", "name", "training", "services"], key)) {
        return `${path}.${key} is not editable`;
      }
    }

    const found = findResource(document.resources, item.resourceId);
    if (found === "missing") {
      return `resources resourceId "${item.resourceId}" does not exist`;
    }
    if (found === "duplicate") {
      return `resources resourceId "${item.resourceId}" is duplicated`;
    }

    if ("name" in item) {
      if (typeof item.name !== "string") return `${path}.name must be a string`;
      found.item.name = item.name;
    }
    if ("training" in item) {
      if (!isPlain(item.training)) return `${path}.training must be an object`;
      for (const key of Object.keys(item.training)) {
        if (key !== "infoUrl") return `${path}.training.${key} is not editable`;
      }
      if ("infoUrl" in item.training) {
        if (typeof item.training.infoUrl !== "string") {
          return `${path}.training.infoUrl must be a string`;
        }
        const training = ensureObject(found.item, "training", `${path}.training`);
        if (typeof training === "string") return training;
        training.infoUrl = item.training.infoUrl;
      }
    }
    if ("services" in item) {
      const servicesError = applyServices(
        found.item,
        item.services,
        `${path}.services`,
      );
      if (servicesError) return servicesError;
    }
  }
  return null;
}

function applyIdList(
  document: Record<string, unknown>,
  key: "attestations",
  patch: unknown,
  copyKey: "html",
): string | null {
  if (!Array.isArray(patch)) return `${key} must be an array`;
  const stored = document[key];
  if (!Array.isArray(stored)) return `${key} does not exist`;
  const seen = new Set<string>();

  for (let index = 0; index < patch.length; index += 1) {
    const item = patch[index];
    const path = `${key}[${index}]`;
    if (!isPlain(item)) return `${path} must be an object`;
    if (typeof item.id !== "string" || !item.id) return `${path}.id is required`;
    if (seen.has(item.id)) return `${key} id "${item.id}" is duplicated`;
    seen.add(item.id);
    for (const field of Object.keys(item)) {
      if (field !== "id" && field !== copyKey) {
        return `${path}.${field} is not editable`;
      }
    }
    const found = findById(stored, "id", item.id);
    if (found === "missing") return `${key} id "${item.id}" does not exist`;
    if (found === "duplicate") return `${key} id "${item.id}" is duplicated`;
    if (copyKey in item) {
      if (typeof item[copyKey] !== "string") {
        return `${path}.${copyKey} must be a string`;
      }
      found.item[copyKey] = item[copyKey];
    }
  }
  return null;
}

function applyAlerts(
  document: Record<string, unknown>,
  patch: unknown,
): string | null {
  if (!Array.isArray(patch)) return "form.alerts must be an array";
  const form = document.form;
  if (!isPlain(form) || !Array.isArray(form.alerts)) {
    return "form.alerts does not exist";
  }
  const seen = new Set<string>();
  for (let index = 0; index < patch.length; index += 1) {
    const item = patch[index];
    const path = `form.alerts[${index}]`;
    if (!isPlain(item)) return `${path} must be an object`;
    if (typeof item.id !== "string" || !item.id) return `${path}.id is required`;
    if (seen.has(item.id)) return `form.alerts id "${item.id}" is duplicated`;
    seen.add(item.id);
    for (const field of Object.keys(item)) {
      if (!includes(["id", "message", "severity"], field)) {
        return `${path}.${field} is not editable`;
      }
    }
    const found = findById(form.alerts, "id", item.id);
    if (found === "missing") return `form.alerts id "${item.id}" does not exist`;
    if (found === "duplicate") return `form.alerts id "${item.id}" is duplicated`;
    if ("message" in item) {
      if (typeof item.message !== "string") return `${path}.message must be a string`;
      found.item.message = item.message;
    }
    if ("severity" in item) {
      if (
        typeof item.severity !== "string" ||
        !includes(ADMIN_ALERT_SEVERITIES, item.severity)
      ) {
        return `${path}.severity must be success, info, warning, or error`;
      }
      found.item.severity = item.severity;
    }
  }
  return null;
}

/**
 * Copy content lists the form can edit when the stored document still relies
 * on code defaults. A stored alerts or attestations array replaces defaults
 * wholesale, so the full list has to be present before one item is edited.
 * Legacy string[] services are replaced with the coerced object only for
 * rooms the patch actually edits. Approval flow and other structural fields
 * are never copied.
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

/** Apply an admin content patch onto a copy of `stored`. */
export function applyAdminSchemaContent(
  stored: Record<string, unknown>,
  patch: unknown,
): AdminContentResult {
  if (!isPlain(patch)) {
    return { ok: false, error: "Content must be a plain object" };
  }

  for (const key of Object.keys(patch)) {
    if (!includes(TOP_LEVEL_KEYS, key)) {
      return { ok: false, error: `${key} is not editable` };
    }
  }

  const document = cloneValue(stored);

  if ("tenant" in patch) {
    if (!isPlain(patch.tenant)) {
      return { ok: false, error: "tenant must be an object" };
    }
    for (const key of Object.keys(patch.tenant)) {
      if (!includes(["name", "logo", "nameForPolicy", "contextLabels"], key)) {
        return { ok: false, error: `tenant.${key} is not editable` };
      }
    }
    const needsTenant = Object.keys(patch.tenant).length > 0;
    if (needsTenant) {
      const tenant = ensureObject(document, "tenant", "tenant");
      if (typeof tenant === "string") return { ok: false, error: tenant };
      const copyError = assignStrings(
        tenant,
        {
          ...("name" in patch.tenant ? { name: patch.tenant.name } : {}),
          ...("logo" in patch.tenant ? { logo: patch.tenant.logo } : {}),
          ...("nameForPolicy" in patch.tenant
            ? { nameForPolicy: patch.tenant.nameForPolicy }
            : {}),
        },
        ["name", "logo", "nameForPolicy"],
        "tenant",
      );
      if (copyError) return { ok: false, error: copyError };
      if ("contextLabels" in patch.tenant) {
        if (!isPlain(patch.tenant.contextLabels)) {
          return { ok: false, error: "tenant.contextLabels must be an object" };
        }
        const labels = ensureObject(
          tenant,
          "contextLabels",
          "tenant.contextLabels",
        );
        if (typeof labels === "string") return { ok: false, error: labels };
        const labelError = assignStrings(
          labels,
          patch.tenant.contextLabels,
          ADMIN_CONTEXT_LABEL_KEYS,
          "tenant.contextLabels",
        );
        if (labelError) return { ok: false, error: labelError };
      }
    }
  }

  if ("resourceName" in patch) {
    if (typeof patch.resourceName !== "string") {
      return { ok: false, error: "resourceName must be a string" };
    }
    document.resourceName = patch.resourceName;
  }

  if ("policy" in patch) {
    if (typeof patch.policy !== "string") {
      return { ok: false, error: "policy must be a string" };
    }
    document.policy = patch.policy;
  }

  if ("attestations" in patch) {
    const error = applyIdList(document, "attestations", patch.attestations, "html");
    if (error) return { ok: false, error };
  }

  if ("emailNotifications" in patch) {
    if (!isPlain(patch.emailNotifications)) {
      return { ok: false, error: "emailNotifications must be an object" };
    }
    const emails = ensureObject(
      document,
      "emailNotifications",
      "emailNotifications",
    );
    if (typeof emails === "string") return { ok: false, error: emails };
    const emailError = assignStrings(
      emails,
      patch.emailNotifications,
      ADMIN_EMAIL_KEYS,
      "emailNotifications",
    );
    if (emailError) return { ok: false, error: emailError };
  }

  if ("form" in patch) {
    if (!isPlain(patch.form)) {
      return { ok: false, error: "form must be an object" };
    }
    for (const key of Object.keys(patch.form)) {
      if (!includes(["alerts", "productionSchedule"], key)) {
        return { ok: false, error: `form.${key} is not editable` };
      }
    }
    if ("alerts" in patch.form || "productionSchedule" in patch.form) {
      const form = ensureObject(document, "form", "form");
      if (typeof form === "string") return { ok: false, error: form };
      if ("alerts" in patch.form) {
        const alertError = applyAlerts(document, patch.form.alerts);
        if (alertError) return { ok: false, error: alertError };
      }
      if ("productionSchedule" in patch.form) {
        if (!isPlain(patch.form.productionSchedule)) {
          return {
            ok: false,
            error: "form.productionSchedule must be an object",
          };
        }
        const schedule = ensureObject(
          form,
          "productionSchedule",
          "form.productionSchedule",
        );
        if (typeof schedule === "string") return { ok: false, error: schedule };
        const scheduleError = assignStrings(
          schedule,
          patch.form.productionSchedule,
          PRODUCTION_SCHEDULE_KEYS,
          "form.productionSchedule",
        );
        if (scheduleError) return { ok: false, error: scheduleError };
      }
    }
  }

  if ("calendarConfig" in patch) {
    if (!isPlain(patch.calendarConfig)) {
      return { ok: false, error: "calendarConfig must be an object" };
    }
    for (const key of Object.keys(patch.calendarConfig)) {
      if (key !== "timeSensitiveRequestWarning") {
        return { ok: false, error: `calendarConfig.${key} is not editable` };
      }
    }
    if ("timeSensitiveRequestWarning" in patch.calendarConfig) {
      const warningPatch = patch.calendarConfig.timeSensitiveRequestWarning;
      if (!isPlain(warningPatch)) {
        return {
          ok: false,
          error: "calendarConfig.timeSensitiveRequestWarning must be an object",
        };
      }
      const calendar = ensureObject(document, "calendarConfig", "calendarConfig");
      if (typeof calendar === "string") return { ok: false, error: calendar };
      const warning = ensureObject(
        calendar,
        "timeSensitiveRequestWarning",
        "calendarConfig.timeSensitiveRequestWarning",
      );
      if (typeof warning === "string") return { ok: false, error: warning };
      const warningError = assignStrings(
        warning,
        warningPatch,
        ["message", "policyLink"],
        "calendarConfig.timeSensitiveRequestWarning",
      );
      if (warningError) return { ok: false, error: warningError };
    }
  }

  if ("resources" in patch) {
    const resourceError = applyResources(document, patch.resources);
    if (resourceError) return { ok: false, error: resourceError };
  }

  return { ok: true, document };
}

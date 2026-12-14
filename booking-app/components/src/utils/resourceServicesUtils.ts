import type {
  Resource,
  ResourceChartFieldConfig,
  ResourceFormOption,
  ResourceFormSectionConfig,
  ResourceServicesConfig,
  ResourceServiceKey,
  ServiceToggle,
  ShowInOrigin,
} from "@/components/src/client/routes/components/schemaTypes";
import { compareResourceIds } from "./resourceOrder";

export type ServiceVisibilityContext = {
  isVIP: boolean;
  isWalkIn: boolean;
  isStandardUser: boolean;
};

/** Room or resource shape accepted by service helpers (booking uses roomId). */
export type ServiceResourceLike = {
  services?: Resource["services"];
  resourceId?: string;
  roomId?: string;
  name?: string;
  parentResourceId?: string;
  calendarId?: string;
  staffingServices?: string[];
  staffingSections?: { name: string; indexes: number[] }[];
};

export function getServiceResourceId(room: ServiceResourceLike): string {
  return room.resourceId ?? room.roomId ?? "";
}

/**
 * Schema rooms for an existing booking's room ids. Used to delete the old
 * calendar event and to find guest copies of it. Includes rooms that have no
 * calendar id so a delete is still attempted.
 */
export function roomsForIds(
  resources: ServiceResourceLike[] | null | undefined,
  roomIds: string[],
): Array<{ roomId: string; calendarId: string }> {
  const wanted = new Set(roomIds.map((id) => id.trim()).filter(Boolean));
  if (!Array.isArray(resources) || wanted.size === 0) return [];
  const rooms: Array<{ roomId: string; calendarId: string }> = [];
  for (const resource of resources) {
    const roomId = getServiceResourceId(resource).trim();
    if (!wanted.has(roomId)) continue;
    rooms.push({
      roomId,
      calendarId: resource.calendarId ? String(resource.calendarId) : "",
    });
  }
  return rooms;
}

/**
 * True when the resource carries an object `services` config — including an
 * intentionally empty `{}` (no services offered). Such rooms are rendered by
 * the schema-driven form only; the legacy tenant-level switches must not
 * appear for them.
 */
export function hasSchemaServicesConfig(room: ServiceResourceLike): boolean {
  const { services } = room;
  return !!services && typeof services === "object" && !Array.isArray(services);
}

/**
 * Equipment sections rendered by the schema-driven form (static text, a
 * details field, a toggle, or description-only). Anything else falls back to
 * the legacy equipment UI in ServicesInput.
 */
export function isSchemaDrivenEquipmentSection(
  cfg: ResourceFormSectionConfig | undefined,
): boolean {
  if (!cfg) return false;
  if (cfg.mode === "static") return true;
  if (cfg.showDetailsField) return true;
  if (cfg.toggle) return true;
  return !!cfg.descriptionHtml && cfg.mode !== "hidden";
}

/**
 * Setup sections rendered as a per-room yes/no switch (details + optional
 * chartfield): a schema setup config that is not a layout choice, static
 * text, or hidden. Mirrors isSecuritySwitchLike for the setup service.
 */
export function isSetupSwitchSection(
  cfg: ResourceFormSectionConfig | undefined,
): boolean {
  if (!cfg) return false;
  const mode = cfg.mode;
  return !isChoiceMode(mode) && mode !== "static" && mode !== "hidden";
}

/**
 * Whether the legacy generic "Room Setup" switch is needed for the selection:
 * only for rooms that are not schema-driven (legacy string[] / no services).
 * Every schema setup section (layout choice, static text, or plain switch) is
 * rendered per room by BookingFormResourceServices, which also owns the
 * legacy roomSetup / setupDetails / chartFieldForRoomSetup scalars it mirrors
 * into — so the generic switch must not be shown next to it, or it would echo
 * another room's selection.
 */
export function needsGenericSetupSwitch(
  rooms: ServiceResourceLike[],
  context: ServiceVisibilityContext,
  tenantShowSetup: boolean,
): boolean {
  if (rooms.length === 0) return tenantShowSetup;
  const hasLegacyRoom = rooms.some((r) => !hasSchemaServicesConfig(r));
  return hasLegacyRoom && tenantShowSetup;
}

/**
 * Resolve a stored staffing option value (e.g. `LIGHTING_TECH_DIY`) to its
 * label. The same value can carry a different label in each room, so the
 * booked rooms are searched first, in booking order. Other resources are a
 * fallback for a value the booked rooms no longer define. Falls back to the
 * raw value when no resource defines it.
 */
export function getStaffingServiceLabel(
  resources: ServiceResourceLike[],
  value: string,
  bookedResources: ServiceResourceLike[] = [],
): string {
  const target = value.trim();
  if (!target) return value;
  for (const resource of [...bookedResources, ...resources]) {
    const label = staffingLabelInResource(resource, target);
    if (label) return label;
  }
  return value;
}

function staffingLabelInResource(
  resource: ServiceResourceLike,
  target: string,
): string | undefined {
  const staffing = getResourceServicesConfig(resource).staffing;
  if (!staffing) return undefined;
  for (const section of Object.values(staffing.sections ?? {})) {
    const found =
      section.options?.find((o) => o.value === target) ??
      section.services?.find((s) => s.value === target);
    if (found?.label) return found.label;
  }
  const flat = staffing.staffingOptions?.find((o) => o.value === target);
  return flat?.label || undefined;
}

/**
 * A room setup value (or label) that is a room's schema default without a
 * chartfield is informational only and does not count as a setup request.
 */
export function isPassiveSetupSelection(
  resources: ServiceResourceLike[],
  value: string,
): boolean {
  const normalized = value.trim();
  if (!normalized) return false;
  return resources.some((resource) => {
    const setup = getResourceServicesConfig(resource).setup;
    if (!setup?.defaultValue) return false;
    const opt = setup.options?.find((o) => o.value === setup.defaultValue);
    if (!opt || opt.chartField) return false;
    return opt.value === normalized || opt.label === normalized;
  });
}

export function isLegacyServicesArray(
  services: Resource["services"] | undefined,
): services is string[] {
  return Array.isArray(services);
}

export function getResourceServicesConfig(
  resource: ServiceResourceLike,
): ResourceServicesConfig {
  const { services } = resource;
  if (!services || isLegacyServicesArray(services)) {
    return {};
  }
  return services;
}

function originAllows(
  showInOrigin: ShowInOrigin | undefined,
  context: ServiceVisibilityContext,
  legacy?: {
    hideForUser?: boolean;
    hideForVIP?: boolean;
    hideForWalkIn?: boolean;
  },
): boolean {
  if (showInOrigin) {
    if (context.isWalkIn) return showInOrigin.walkIn !== false;
    if (context.isVIP) return showInOrigin.VIP !== false;
    if (context.isStandardUser) return showInOrigin.user !== false;
    return true;
  }
  if (legacy) {
    if (context.isWalkIn && legacy.hideForWalkIn) return false;
    if (context.isVIP && legacy.hideForVIP) return false;
    if (context.isStandardUser && legacy.hideForUser) return false;
  }
  return true;
}

export function resourceHasService(
  resource: ServiceResourceLike,
  key: ResourceServiceKey,
): boolean {
  if (isLegacyServicesArray(resource.services)) {
    if (key === "annex") {
      return (
        resource.services.includes("annex") ||
        resource.services.includes("auxiliarySpace")
      );
    }
    return resource.services.includes(key);
  }
  const config = getResourceServicesConfig(resource);
  if (key === "annex") {
    return config.annex != null || config.auxiliarySpace != null;
  }
  if (key === "auxiliarySpace") {
    return config.auxiliarySpace != null || config.annex != null;
  }
  return config[key] != null;
}

export function anyRoomHasService(
  rooms: ServiceResourceLike[],
  key: ResourceServiceKey,
): boolean {
  return rooms.some((room) => resourceHasService(room, key));
}

export function getServiceSectionConfig(
  resource: ServiceResourceLike,
  key: ResourceServiceKey,
): ResourceFormSectionConfig | undefined {
  const config = getResourceServicesConfig(resource);
  if (key === "annex") {
    return config.annex ?? config.auxiliarySpace;
  }
  if (key === "auxiliarySpace") {
    return config.auxiliarySpace ?? config.annex;
  }
  if (key === "staffing") {
    const staffing = config.staffing;
    if (!staffing) return undefined;
    const hasSections =
      !!staffing.sections && Object.keys(staffing.sections).length > 0;
    // Adapt staffing (different shape) for shared visibility checks.
    return {
      showInOrigin: staffing.showInOrigin,
      label: staffing.label,
      descriptionHtml: staffing.descriptionHtml,
      toggle: staffing.toggle,
      ...(staffing.autoCloseout !== undefined
        ? { autoCloseout: staffing.autoCloseout }
        : {}),
      mode: staffing.mode ?? (hasSections ? undefined : "static"),
      hideForUser: staffing.hideForUser,
      hideForVIP: staffing.hideForVIP,
      hideForWalkIn: staffing.hideForWalkIn,
    };
  }
  const section = config[key];
  if (!section) return undefined;
  return section as ResourceFormSectionConfig;
}

export function shouldShowServiceSection(
  config: ResourceFormSectionConfig | undefined,
  context: ServiceVisibilityContext,
): boolean {
  if (!config || config.mode === "hidden") return false;
  return originAllows(config.showInOrigin, context, config);
}

/** Toggle lock for one section; omitted means the user controls the switch. */
export function getServiceToggle(
  config: { toggle?: ServiceToggle } | undefined,
): ServiceToggle {
  return config?.toggle ?? "optional";
}

export function isServiceToggleLocked(
  config: { toggle?: ServiceToggle } | undefined,
): boolean {
  return getServiceToggle(config) !== "optional";
}

/** Form value a locked switch must hold, or null when the user decides. */
export function lockedToggleValue(toggle: ServiceToggle): "yes" | "no" | null {
  if (toggle === "on") return "yes";
  if (toggle === "off") return "no";
  return null;
}

/**
 * Combine toggles for a service whose form value is shared across every
 * selected room (catering / cleaning / security / staffing). Rules:
 * - "on" if any room locks it on
 * - "off" only if every room locks it off
 * - "optional" otherwise (or when no room offers the service)
 */
export function combineServiceToggles(toggles: ServiceToggle[]): ServiceToggle {
  if (toggles.length === 0) return "optional";
  if (toggles.includes("on")) return "on";
  if (toggles.every((t) => t === "off")) return "off";
  return "optional";
}

export function resolveSharedServiceToggle(
  rooms: ServiceResourceLike[],
  key: ResourceServiceKey,
  context: ServiceVisibilityContext,
): ServiceToggle {
  return combineServiceToggles(
    getRoomsWithVisibleService(rooms, key, context).map((room) =>
      getServiceToggle(getServiceSectionConfig(room, key)),
    ),
  );
}

/** Security is only lockable in switch / checkbox mode (radio has no switch). */
export function isSecuritySwitchLike(
  config: ResourceFormSectionConfig | undefined,
): boolean {
  const mode = config?.mode;
  return !isChoiceMode(mode) && mode !== "static" && mode !== "hidden";
}

export function resolveSecurityToggle(
  rooms: ServiceResourceLike[],
  context: ServiceVisibilityContext,
): ServiceToggle {
  return combineServiceToggles(
    getRoomsWithVisibleService(rooms, "security", context)
      .map((room) => getServiceSectionConfig(room, "security"))
      .filter(isSecuritySwitchLike)
      .map(getServiceToggle),
  );
}

export function getRoomsWithVisibleService(
  rooms: ServiceResourceLike[],
  key: ResourceServiceKey,
  context: ServiceVisibilityContext,
): ServiceResourceLike[] {
  // Annex / auxiliary space is rendered on the room selection page, not the services form.
  if (key === "annex" || key === "auxiliarySpace") {
    return [];
  }

  return rooms.filter((room) => {
    if (!resourceHasService(room, key)) return false;
    const section = getServiceSectionConfig(room, key);
    if (!section) {
      // Legacy string[] resources have no section config — show when offered.
      return isLegacyServicesArray(room.services);
    }
    return shouldShowServiceSection(section, context);
  });
}

function annexResourceLabel(resource: ServiceResourceLike): string {
  const resourceId = getServiceResourceId(resource);
  return [resourceId, resource.name].filter(Boolean).join(" ");
}

/** Annex (auxiliary space) resources whose parentResourceId points at this room. */
export function getAnnexChildResources(
  parentRoom: ServiceResourceLike,
  allResources: ServiceResourceLike[],
): ServiceResourceLike[] {
  const parentId = getServiceResourceId(parentRoom);
  if (!parentId) return [];
  return allResources
    .filter((r) => r.parentResourceId === parentId)
    .sort((a, b) =>
      compareResourceIds(getServiceResourceId(a), getServiceResourceId(b)),
    );
}

/**
 * Annex options for a parent room (used on the room selection page).
 * Child resources (parentResourceId) are the source of truth; the
 * services.annex options list is a fallback for tenants whose annex spaces
 * are not registered as resources yet.
 */
export function getAnnexOptions(
  resource: ServiceResourceLike,
  allResources?: ServiceResourceLike[],
): ResourceFormOption[] {
  if (allResources) {
    const children = getAnnexChildResources(resource, allResources);
    if (children.length > 0) {
      return children.map((child) => ({
        value: getServiceResourceId(child),
        label: annexResourceLabel(child),
      }));
    }
  }
  const section = getServiceSectionConfig(resource, "annex");
  return section?.options ?? [];
}

/**
 * Annex resources the user has checked under any selected parent room,
 * resolved against the tenant resources. Only registered annex resources
 * (parentResourceId set) are returned; legacy option values with no resource
 * resolve to nothing. Sorted numerically by resource ID.
 */
export function getSelectedAnnexResources(
  annexByRoom: Record<string, string[]> | undefined,
  allResources: ServiceResourceLike[],
): ServiceResourceLike[] {
  if (!annexByRoom || typeof annexByRoom !== "object") return [];
  const selectedIds = new Set<string>();
  for (const values of Object.values(annexByRoom)) {
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      const id = String(value).trim();
      if (id) selectedIds.add(id);
    }
  }
  if (selectedIds.size === 0) return [];
  return allResources
    .filter(
      (r) => r.parentResourceId && selectedIds.has(getServiceResourceId(r)),
    )
    .sort((a, b) =>
      compareResourceIds(getServiceResourceId(a), getServiceResourceId(b)),
    );
}

/**
 * Rooms whose services the booking form should render: the selected rooms
 * plus every checked annex space. Annex spaces are never in `selectedRooms`
 * (they are picked as checkboxes under their parent), so without this their
 * own `services` config would never reach the form. Rooms and annex spaces
 * are merged into one list in resource display order.
 */
export function getServiceRooms(
  selectedRooms: ServiceResourceLike[],
  annexByRoom: Record<string, string[]> | undefined,
  allResources: ServiceResourceLike[],
): ServiceResourceLike[] {
  const annexRooms = getSelectedAnnexResources(annexByRoom, allResources);
  if (annexRooms.length === 0) return selectedRooms;
  const selectedIds = new Set(selectedRooms.map(getServiceResourceId));
  return [
    ...selectedRooms,
    ...annexRooms.filter((r) => !selectedIds.has(getServiceResourceId(r))),
  ].sort((a, b) =>
    compareResourceIds(getServiceResourceId(a), getServiceResourceId(b)),
  );
}

/** Every form field that stores a value keyed by room / annex resource id. */
export const SERVICE_BY_ROOM_FIELDS = [
  "roomSetupByRoom",
  "setupDetailsByRoom",
  "chartFieldForRoomSetupByRoom",
  "furnishingsByRoom",
  "chartFieldForFurnishingsByRoom",
  "furnishingsDetailsByRoom",
  "equipmentServicesDetailsByRoom",
  "cateringByRoom",
  "chartFieldForCateringByRoom",
  "cleaningByRoom",
  "chartFieldForCleaningByRoom",
  "hireSecurityByRoom",
  "chartFieldForSecurityByRoom",
] as const;

export type ServiceByRoomField = (typeof SERVICE_BY_ROOM_FIELDS)[number];

/**
 * Drop per-room service entries for rooms that are no longer part of the
 * booking. Answers for an annex space (or a parent room) linger in the form
 * maps after the user unchecks it on the room page; without this they would
 * be saved and shown as if that room still requested the service.
 */
export function pruneServiceMapsToRooms<
  T extends Partial<Record<ServiceByRoomField, Record<string, string>>>,
>(data: T, rooms: ServiceResourceLike[]): T {
  const keep = new Set(rooms.map(getServiceResourceId));
  const next: T = { ...data };
  let changed = false;
  for (const field of SERVICE_BY_ROOM_FIELDS) {
    const map = data[field];
    if (!map || typeof map !== "object" || Array.isArray(map)) continue;
    const entries = Object.entries(map);
    if (entries.every(([roomId]) => keep.has(roomId))) continue;
    next[field] = Object.fromEntries(
      entries.filter(([roomId]) => keep.has(roomId)),
    ) as T[typeof field];
    changed = true;
  }
  // Same reference when nothing was dropped, so callers can skip a re-render.
  return changed ? next : data;
}

export const ROOM_CALENDAR_ID_NOT_FOUND = "ROOM CALENDAR ID NOT FOUND";
export const TENANT_RESOURCES_UNAVAILABLE = "TENANT RESOURCES UNAVAILABLE";

type ResolvedRoomCalendars = {
  missingRoomId?: string;
  /** Resource catalog was empty, so no selected room could be matched. */
  resourcesUnavailable?: boolean;
};

/**
 * Replace client-supplied calendar ids with the tenant schema's calendar for
 * each selected room.
 *
 * An empty catalog is reported as `resourcesUnavailable` — the fetch failed,
 * or every resource was skipped — rather than blamed on whichever room was
 * selected. A room missing from a non-empty catalog is `missingRoomId`.
 */
export function resolveSelectedRoomCalendars<
  T extends { roomId?: string | number | null },
>(
  selectedRooms: T[] | null | undefined,
  resources: ServiceResourceLike[] | null | undefined,
): ResolvedRoomCalendars & {
  rooms: Array<
    Omit<T, "roomId" | "calendarId"> & { roomId: string; calendarId: string }
  >;
} {
  if (!Array.isArray(selectedRooms) || selectedRooms.length === 0) {
    return { rooms: [] };
  }
  const list = Array.isArray(resources) ? resources : [];
  if (list.length === 0) {
    return { rooms: [], resourcesUnavailable: true };
  }
  const rooms: Array<
    Omit<T, "roomId" | "calendarId"> & { roomId: string; calendarId: string }
  > = [];

  for (const room of selectedRooms) {
    const roomId = String(room?.roomId ?? "").trim();
    const match = list.find(
      (resource) => getServiceResourceId(resource) === roomId,
    );
    const calendarId = match?.calendarId ? String(match.calendarId) : "";
    if (!roomId || !calendarId) {
      return { rooms: [], missingRoomId: roomId || "unknown" };
    }
    rooms.push({ ...room, roomId, calendarId });
  }

  return { rooms };
}

/**
 * Message for a failed room-calendar resolution, or null when every selected
 * room resolved. Logs the actual cause so an empty catalog is not reported
 * as a missing room.
 */
export function roomCalendarResolutionError(
  result: ResolvedRoomCalendars,
): string | null {
  if (result.resourcesUnavailable) {
    console.error(
      "Refusing booking write: tenant resource list is empty, so room calendars could not be resolved",
    );
    return TENANT_RESOURCES_UNAVAILABLE;
  }
  if (result.missingRoomId) {
    console.error(
      `Refusing booking write: schema has no calendar for room ${result.missingRoomId}`,
    );
    return ROOM_CALENDAR_ID_NOT_FOUND;
  }
  return null;
}

/**
 * Resolve selected auxiliary spaces to the calendar IDs of their annex
 * resources so they can be invited to the parent booking's calendar event.
 * Values that don't match an annex resource (legacy options without a
 * registered resource) resolve to nothing.
 */
export function resolveAnnexCalendarIds(
  annexByRoom: Record<string, string[]> | undefined,
  allResources: ServiceResourceLike[],
): string[] {
  if (!annexByRoom || typeof annexByRoom !== "object") return [];

  const calendarIds = new Set<string>();
  for (const values of Object.values(annexByRoom)) {
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      const resource = allResources.find(
        (r) => r.parentResourceId && getServiceResourceId(r) === String(value),
      );
      if (resource?.calendarId) {
        calendarIds.add(resource.calendarId);
      }
    }
  }
  return [...calendarIds];
}

/**
 * Merge a booking's comma-joined room list with its selected auxiliary
 * spaces into one display string, numerically sorted to match the calendar
 * column order. Example: `"202, 1201"` + `{202: ["202GR"]}` → `"202, 202GR, 1201"`.
 */
export function mergeRoomIdsWithAnnex(
  roomId: string | undefined,
  annexByRoom: Record<string, string[]> | undefined,
): string {
  const merged = String(roomId ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (annexByRoom && typeof annexByRoom === "object") {
    for (const values of Object.values(annexByRoom)) {
      if (!Array.isArray(values)) continue;
      for (const value of values) {
        const id = String(value).trim();
        if (id && !merged.includes(id)) merged.push(id);
      }
    }
  }
  return merged.sort(compareResourceIds).join(", ");
}

/**
 * Format selected auxiliary spaces for calendar descriptions / detail UI.
 * Example: `1201: 1200L-6 Seminar Foyer, 1204 Seminar Lounge; 103: Garage Green Room`
 */
/**
 * Rows for a per-room service map: "roomId: value" plus its chartfield when
 * present, for each room that requested the service. Empty for no map.
 */
export function formatServiceByRoom(map: unknown, chartMap: unknown): string[] {
  if (!map || typeof map !== "object" || Array.isArray(map)) return [];
  const charts =
    chartMap && typeof chartMap === "object" && !Array.isArray(chartMap)
      ? (chartMap as Record<string, unknown>)
      : {};
  const rows: string[] = [];
  for (const [roomId, raw] of Object.entries(map as Record<string, unknown>)) {
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value || value.toLowerCase() === "no") continue;
    const chart = charts[roomId];
    const label = value.toLowerCase() === "yes" ? "yes" : value;
    rows.push(
      typeof chart === "string" && chart.trim()
        ? `${roomId}: ${label} (chartfield: ${chart.trim()})`
        : `${roomId}: ${label}`,
    );
  }
  return rows;
}

/** Labels for one parent room's selected auxiliary spaces, without a roomId prefix. */
export function formatAnnexSelectionsForRoom(
  annexByRoom: Record<string, string[]> | undefined,
  roomId: string,
  rooms: ServiceResourceLike[],
): string {
  if (!annexByRoom || typeof annexByRoom !== "object") return "";
  const values = annexByRoom[roomId];
  if (!Array.isArray(values) || values.length === 0) return "";

  const room = rooms.find((r) => getServiceResourceId(r) === String(roomId));
  const options = room ? getAnnexOptions(room, rooms) : [];
  return values
    .map((value) => {
      const annexResource = rooms.find(
        (r) => r.parentResourceId && getServiceResourceId(r) === String(value),
      );
      if (annexResource) return annexResourceLabel(annexResource);
      const opt = options.find((o) => o.value === value);
      return opt?.label ?? value;
    })
    .join(", ");
}

export function formatAnnexByRoomForDisplay(
  annexByRoom: Record<string, string[]> | undefined,
  rooms: ServiceResourceLike[],
): string {
  if (!annexByRoom || typeof annexByRoom !== "object") return "";

  const parts: string[] = [];
  for (const roomId of Object.keys(annexByRoom)) {
    const labels = formatAnnexSelectionsForRoom(annexByRoom, roomId, rooms);
    if (labels) parts.push(`${roomId}: ${labels}`);
  }
  return parts.join("; ");
}

export function anyRoomHasVisibleService(
  rooms: ServiceResourceLike[],
  key: ResourceServiceKey,
  context: ServiceVisibilityContext,
): boolean {
  return getRoomsWithVisibleService(rooms, key, context).length > 0;
}

export function optionRequiresChartField(
  option: ResourceFormOption | undefined,
): boolean {
  return !!option?.chartField;
}

export function sectionRequiresChartField(
  config: ResourceFormSectionConfig | undefined,
): boolean {
  return !!config?.chartField;
}

export function getOptionChartField(
  option: ResourceFormOption | undefined,
): ResourceChartFieldConfig | undefined {
  return option?.chartField;
}

/** Radio and select both render as a choice list. */
export function isChoiceMode(
  mode: ResourceFormSectionConfig["mode"] | undefined,
): boolean {
  return mode === "radio" || mode === "select";
}

/** Derive deprecated form.services flags from resource.services keys */
export function deriveFormServicesFlags(resources: ServiceResourceLike[]): {
  showCatering: boolean;
  showEquipment: boolean;
  showSecurity: boolean;
  showSetup: boolean;
  showStaffing: boolean;
  showFurnishings: boolean;
} {
  return {
    showSetup: anyRoomHasService(resources, "setup"),
    showEquipment: anyRoomHasService(resources, "equipment"),
    showStaffing: anyRoomHasService(resources, "staffing"),
    showCatering: anyRoomHasService(resources, "catering"),
    showSecurity: anyRoomHasService(resources, "security"),
    showFurnishings: anyRoomHasService(resources, "furnishings"),
  };
}

/**
 * Rooms with at least one service section the origin can see. The annex
 * section is excluded: it is rendered on the room page, not the Services step.
 */
export function getRoomsWithAnyVisibleService(
  rooms: ServiceResourceLike[],
  context: ServiceVisibilityContext,
): ServiceResourceLike[] {
  return rooms.filter((room) => {
    const config = getResourceServicesConfig(room);
    return (Object.keys(config) as (keyof typeof config)[]).some((key) => {
      if (key === "annex" || key === "auxiliarySpace") return false;
      const section = getServiceSectionConfig(room, key);
      if (!section) return false;
      return shouldShowServiceSection(section, context);
    });
  });
}

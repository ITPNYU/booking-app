import { describe, expect, it } from "vitest";

import {
  applyAdminSchemaContent,
  buildAdminContentPatch,
  contentEditBase,
  resolveAdminFields,
} from "@/lib/tenant/adminSchemaContent";
import { defaultAdminFields } from "@/lib/tenant/defaultAdminFields";

const stored = {
  tenantId: "mc",
  tenant: {
    name: "Media Commons",
    logo: "/logo.svg",
    nameForPolicy: "MC",
    contextLabels: { user: "User", worker: "PA" },
  },
  policy: "<p>old policy</p>",
  resourceName: "Room",
  approvalFlow: { id: "mc-flow", initial: "start", states: { start: {} } },
  supportPA: true,
  origins: { VIP: true, walkIn: false },
  attestations: [{ id: "checklist", html: "<p>old agreement</p>" }],
  emailNotifications: { declined: "sorry" },
  ccEmails: {
    approved: { development: "dev@nyu.edu", staging: "stage@nyu.edu", production: "prod@nyu.edu" },
  },
  form: {
    showBookingType: true,
    alerts: [
      {
        id: "needsApproval",
        slot: "status",
        severity: "warning",
        message: "old message",
        when: { autoApproval: "ineligible" },
      },
    ],
    productionSchedule: {
      enabled: true,
      requiredAboveHours: 4,
      label: "Old schedule",
      description: "old description",
      templateLink: "https://old.example",
      templateLinkText: "old link",
      calendarBannerMessage: "old banner",
    },
  },
  calendarConfig: {
    startHour: { student: "09:00:00" },
    slotUnit: { student: 15 },
    multipleResourceSelect: false,
    timeSensitiveRequestWarning: {
      hours: 48,
      isActive: true,
      message: "old warning",
      policyLink: "https://policy.example",
    },
  },
  resources: [
    {
      resourceId: "202",
      name: "Lecture",
      calendarId: "cal-202",
      calendarIdProd: "cal-202-prod",
      capacity: 30,
    },
  ],
};

describe("default admin fields", () => {
  it("grants the initial paths and describes email text", () => {
    const fields = defaultAdminFields();
    const paths = fields.map((field) => field.path);
    expect(paths).toContain("policy");
    expect(paths).toContain("resources");
    expect(paths).not.toContain("approvalFlow");
    expect(paths).not.toContain("adminFields");
    expect(paths.some((path) => path.endsWith(".development"))).toBe(false);
    expect(paths).not.toContain("form.alerts.slot");
    expect(paths).not.toContain("form.alerts.id");
    const declined = fields.find((field) => field.path === "emailNotifications.declined");
    expect(declined?.description).toMatch(/declined/i);
  });

  it("uses the initial list when a document has never stored one", () => {
    expect(resolveAdminFields({ tenantId: "mc" }).map((field) => field.path)).toContain(
      "resources",
    );
    expect(resolveAdminFields({ adminFields: [] })).toEqual([]);
    expect(
      resolveAdminFields({
        adminFields: [{ path: "approvalFlow", description: "Who approves." }],
      }),
    ).toEqual([{ path: "approvalFlow", description: "Who approves." }]);
  });
});

describe("applyAdminSchemaContent", () => {
  it("applies granted copy and leaves uncovered fields unchanged", () => {
    const snapshot = structuredClone(stored);
    const result = applyAdminSchemaContent(stored, {
      tenant: { name: "New Name", contextLabels: { user: "Member" } },
      policy: "<p>new policy</p>",
      attestations: [{ id: "checklist", html: "<p>new agreement</p>" }],
      emailNotifications: { declined: "nope", requestedUser: "got it" },
      form: {
        alerts: [{ id: "needsApproval", message: "new message", severity: "info" }],
        productionSchedule: { label: "Schedule", enabled: false },
        showBookingType: false,
      },
      calendarConfig: {
        startHour: { student: "08:00:00" },
        timeSensitiveRequestWarning: { message: "hurry" },
      },
    });

    expect(stored).toEqual(snapshot);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.document.tenant).toMatchObject({
      name: "New Name",
      logo: "/logo.svg",
      nameForPolicy: "MC",
      contextLabels: { user: "Member", worker: "PA" },
    });
    expect(result.document.policy).toBe("<p>new policy</p>");
    expect(result.document.resourceName).toBe("Room");
    expect(result.document.approvalFlow).toEqual(stored.approvalFlow);
    expect(result.document.supportPA).toBe(true);
    expect(result.document.attestations).toEqual([
      { id: "checklist", html: "<p>new agreement</p>" },
    ]);
    expect(result.document.emailNotifications).toEqual({
      declined: "nope",
      requestedUser: "got it",
    });

    const form = result.document.form as {
      showBookingType: boolean;
      alerts: Record<string, unknown>[];
      productionSchedule: Record<string, unknown>;
    };
    expect(form.showBookingType).toBe(false);
    expect(form.alerts[0]).toEqual({
      id: "needsApproval",
      slot: "status",
      severity: "info",
      message: "new message",
      when: { autoApproval: "ineligible" },
    });
    expect(form.productionSchedule).toMatchObject({
      enabled: false,
      requiredAboveHours: 4,
      label: "Schedule",
    });
    expect(result.document.calendarConfig).toMatchObject({
      startHour: { student: "08:00:00" },
      multipleResourceSelect: false,
      timeSensitiveRequestWarning: expect.objectContaining({
        hours: 48,
        message: "hurry",
      }),
    });
  });

  it("updates rooms and keeps calendar ids, chart fields, option values, and legacy staffing", () => {
    const result = applyAdminSchemaContent(
      {
        ...stored,
        resources: [
          {
            resourceId: "202",
            name: "Lecture",
            calendarId: "cal-202",
            calendarIdProd: "cal-202-prod",
            capacity: 30,
            staffingServices: ["audio"],
            staffingSections: [{ name: "Audio", indexes: [0] }],
            services: {
              setup: {
                label: "Setup",
                defaultValue: "chairs",
                options: [{ value: "chairs", label: "Chairs", calendarId: "opt-cal" }],
              },
              staffing: {
                label: "Staff",
                sections: {
                  audio: {
                    label: "Audio",
                    defaultValue: "tech",
                    options: [{ value: "tech", label: "Tech" }],
                  },
                },
              },
              catering: {
                label: "Catering",
                chartField: { label: "Account", required: true },
              },
            },
          },
        ],
      },
      {
        resources: [
          {
            resourceId: "202",
            name: "Hall",
            calendarId: "cal-new",
            calendarIdProd: "cal-prod-new",
            capacity: 12,
            staffingServices: ["video"],
            staffingSections: [],
            services: {
              setup: {
                label: "Changed setup",
                defaultValue: "tables",
                descriptionHtml: "<p>new setup</p>",
                options: [{ label: "Seats" }],
              },
              staffing: {
                label: "Changed staff",
                sections: {
                  audio: {
                    label: "Sound",
                    defaultValue: "other",
                    options: [{ label: "Engineer" }],
                  },
                },
              },
              catering: {
                label: "Food",
                descriptionHtml: "<p>new catering</p>",
                chartField: { label: "Hacked", required: false },
              },
            },
          },
          { resourceId: "300", name: "Studio", calendarId: "cal-300" },
        ],
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rooms = result.document.resources as Record<string, unknown>[];
    expect(rooms).toHaveLength(2);
    expect(rooms[0]).toMatchObject({
      resourceId: "202",
      name: "Hall",
      calendarId: "cal-202",
      calendarIdProd: "cal-202-prod",
      capacity: 12,
      staffingServices: ["audio"],
      staffingSections: [{ name: "Audio", indexes: [0] }],
    });
    expect(rooms[0].services).toEqual({
      setup: {
        label: "Setup",
        defaultValue: "chairs",
        descriptionHtml: "<p>new setup</p>",
        options: [{ value: "chairs", label: "Seats", calendarId: "opt-cal" }],
      },
      staffing: {
        label: "Staff",
        sections: {
          audio: {
            label: "Sound",
            defaultValue: "tech",
            options: [{ value: "tech", label: "Engineer" }],
          },
        },
      },
      catering: {
        label: "Catering",
        descriptionHtml: "<p>new catering</p>",
        chartField: { label: "Account", required: true },
      },
    });
    expect(rooms[1]).toEqual({ resourceId: "300", name: "Studio" });
    expect(result.document.policy).toBe(stored.policy);
  });

  it("does not copy a removed room's calendar id onto a new room", () => {
    const result = applyAdminSchemaContent(
      {
        ...stored,
        resources: [
          { resourceId: "100", name: "Old", calendarId: "cal-old", capacity: 4 },
          { resourceId: "202", name: "Lecture", calendarId: "cal-202", capacity: 30 },
        ],
      },
      {
        resources: [
          { resourceId: "202", name: "Hall", capacity: 12 },
          { resourceId: "300", name: "Studio", calendarId: "cal-stolen" },
        ],
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rooms = result.document.resources as Record<string, unknown>[];
    expect(rooms[0]).toEqual({
      resourceId: "202",
      name: "Hall",
      calendarId: "cal-202",
      capacity: 12,
    });
    expect(rooms[1]).toEqual({ resourceId: "300", name: "Studio" });
  });

  it("keeps each option value with its label after the first option is removed", () => {
    const storedRoom = {
      resourceId: "103",
      name: "Garage",
      services: {
        staffing: {
          sections: {
            audio: {
              options: [
                { value: "DIY", label: "No Technician" },
                { value: "GENERAL", label: "General House Tech" },
                { value: "A1", label: "A1 Live Sound Engineer" },
              ],
            },
          },
        },
      },
    };
    const draft = {
      ...stored,
      resources: [storedRoom],
    };
    const patch = buildAdminContentPatch(
      {
        ...draft,
        resources: [
          {
            ...storedRoom,
            services: {
              staffing: {
                sections: {
                  audio: {
                    options: [
                      { value: "GENERAL", label: "General House Tech" },
                      { value: "A1", label: "A1 Live Sound Engineer" },
                    ],
                  },
                },
              },
            },
          },
        ],
      },
      defaultAdminFields(),
    );
    const options = (
      patch.resources as {
        services: { staffing: { sections: { audio: { options: { value?: string; label: string }[] } } } };
      }[]
    )[0].services.staffing.sections.audio.options;
    expect(options).toEqual([
      { value: "GENERAL", label: "General House Tech" },
      { value: "A1", label: "A1 Live Sound Engineer" },
    ]);

    const result = applyAdminSchemaContent({ ...stored, resources: [storedRoom] }, patch);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const saved = (
      result.document.resources as {
        services: { staffing: { sections: { audio: { options: unknown } } } };
      }[]
    )[0].services.staffing.sections.audio.options;
    expect(saved).toEqual([
      { value: "GENERAL", label: "General House Tech" },
      { value: "A1", label: "A1 Live Sound Engineer" },
    ]);
  });

  it("does not copy another room onto a new room with a blank resource id", () => {
    const result = applyAdminSchemaContent(
      {
        ...stored,
        resources: [
          { resourceId: "100", name: "Old", calendarId: "cal-old", capacity: 4 },
        ],
      },
      {
        resources: [
          { resourceId: "100", name: "Old", capacity: 4 },
          { resourceId: "", name: "New" },
        ],
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rooms = result.document.resources as Record<string, unknown>[];
    expect(rooms[1]).toEqual({ resourceId: "", name: "New" });
    expect(rooms[1].calendarId).toBeUndefined();
  });

  it("keeps a room added after the page loaded", () => {
    const result = applyAdminSchemaContent(
      {
        ...stored,
        resources: [
          { resourceId: "100", name: "A", calendarId: "cal-a", capacity: 4 },
          { resourceId: "202", name: "B", calendarId: "cal-b", capacity: 8 },
        ],
      },
      {
        policy: "<p>new</p>",
        resources: [{ resourceId: "100", name: "A renamed", capacity: 4 }],
      },
      undefined,
      { loadedResourceIds: ["100"] },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rooms = result.document.resources as Record<string, unknown>[];
    expect(rooms).toEqual([
      { resourceId: "100", name: "A renamed", calendarId: "cal-a", capacity: 4 },
      { resourceId: "202", name: "B", calendarId: "cal-b", capacity: 8 },
    ]);
    expect(result.document.policy).toBe("<p>new</p>");
  });

  it("removes a room the loaded page deleted and keeps one it never loaded", () => {
    const result = applyAdminSchemaContent(
      {
        ...stored,
        resources: [
          { resourceId: "100", name: "A", calendarId: "cal-a" },
          { resourceId: "202", name: "B", calendarId: "cal-b" },
          { resourceId: "300", name: "C", calendarId: "cal-c" },
        ],
      },
      { resources: [{ resourceId: "202", name: "Hall" }] },
      undefined,
      { loadedResourceIds: ["100", "202"] },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rooms = result.document.resources as Record<string, unknown>[];
    expect(rooms.map((room) => room.resourceId)).toEqual(["202", "300"]);
    expect(rooms[0]).toMatchObject({ name: "Hall", calendarId: "cal-b" });
    expect(rooms[1]).toMatchObject({ name: "C", calendarId: "cal-c" });
  });

  it("rejects a save that would recreate a room deleted since the page loaded", () => {
    const result = applyAdminSchemaContent(
      {
        ...stored,
        resources: [{ resourceId: "202", name: "B", calendarId: "cal-b" }],
      },
      {
        resources: [
          { resourceId: "100", name: "A" },
          { resourceId: "202", name: "B" },
        ],
      },
      undefined,
      { loadedResourceIds: ["100", "202"] },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('resourceId "100" was removed');
  });

  it("rejects development copies, alert slots, and the field list itself", () => {
    const cases = [
      { ccEmails: { approved: { development: "dev@nyu.edu" } } },
      { form: { alerts: [{ id: "needsApproval", slot: "notice" }] } },
      { adminFields: [{ path: "approvalFlow" }] },
      { tenantId: "itp" },
      { approvalFlow: { id: "other" } },
      { attestations: [{ id: "extra", html: "<p>nope</p>" }] },
    ];
    for (const patch of cases) {
      const result = applyAdminSchemaContent(stored, patch);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error).toMatch(/not editable|does not exist/);
    }
  });

  it("allows approvalFlow when the stored list grants it", () => {
    const result = applyAdminSchemaContent(
      stored,
      { approvalFlow: { id: "other" } },
      [{ path: "approvalFlow" }],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.approvalFlow).toEqual({ id: "other" });
    expect(result.document.policy).toBe(stored.policy);
  });

  it("rejects prototype keys instead of copying them onto the document", () => {
    const marker = Symbol("pollution-check");
    const proto = Object.prototype as { [marker]?: boolean };
    expect(proto[marker]).toBeUndefined();

    const payload = JSON.parse('{"__proto__": {"polluted": true}, "policy": "<p>x</p>"}');
    const result = applyAdminSchemaContent(stored, payload);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("__proto__");
    expect(stored.policy).toBe("<p>old policy</p>");
    expect(proto[marker]).toBeUndefined();
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();

    const nested = applyAdminSchemaContent(stored, {
      tenant: JSON.parse('{"name": "Ok", "constructor": {"prototype": {"polluted": true}}}'),
    });
    expect(nested.ok).toBe(false);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it("still rejects adminFields and tenantId when a stored entry names them", () => {
    const grants = [{ path: "adminFields" }, { path: "tenantId" }, { path: "policy" }];
    expect(applyAdminSchemaContent(stored, { adminFields: [] }, grants).ok).toBe(false);
    expect(applyAdminSchemaContent(stored, { tenantId: "itp" }, grants).ok).toBe(false);
    const policy = applyAdminSchemaContent(stored, { policy: "<p>ok</p>" }, grants);
    expect(policy.ok).toBe(true);
  });
});

describe("contentEditBase", () => {
  it("does not copy structural defaults when the patch is only a label", () => {
    const raw = { tenant: { name: "A" }, resources: [] };
    const coerced = {
      tenant: { name: "A" },
      approvalFlow: { id: "injected" },
      supportPA: true,
      form: {
        alerts: [{ id: "a", message: "m", severity: "info", slot: "notice" }],
      },
      resources: [],
    };
    const base = contentEditBase(raw, coerced, { tenant: { name: "B" } });
    expect(base).toEqual(raw);
  });

  it("materializes default alerts before an alert edit", () => {
    const raw = { tenant: { name: "A" } };
    const coerced = {
      tenant: { name: "A" },
      approvalFlow: { id: "injected" },
      form: {
        showBookingType: true,
        alerts: [{ id: "a", message: "m", severity: "info", slot: "notice" }],
      },
    };
    const patch = { form: { alerts: [{ id: "a", message: "edited" }] } };
    const base = contentEditBase(raw, coerced, patch);
    expect(base).not.toHaveProperty("approvalFlow");
    expect((base.form as { alerts: unknown }).alerts).toEqual(coerced.form.alerts);
    expect(base.form).not.toHaveProperty("showBookingType");

    const applied = applyAdminSchemaContent(base, patch);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const alerts = (applied.document.form as { alerts: { id: string; message: string; slot: string }[] })
      .alerts;
    expect(alerts[0]).toMatchObject({ id: "a", message: "edited", slot: "notice" });
    expect(applied.document).not.toHaveProperty("approvalFlow");
  });

  it("replaces a legacy service list on the base for the edited room", () => {
    const raw = {
      resources: [{ resourceId: "1", name: "Room", services: ["catering"] }],
    };
    const coerced = {
      approvalFlow: { id: "injected" },
      resources: [
        {
          resourceId: "1",
          name: "Room",
          calendarId: "should-not-copy",
          services: { catering: { label: "Catering", mode: "static" } },
        },
      ],
    };
    const patch = {
      resources: [
        {
          resourceId: "1",
          services: { catering: { descriptionHtml: "<p>new</p>" } },
        },
      ],
    };
    const base = contentEditBase(raw, coerced, patch);
    expect(base).not.toHaveProperty("approvalFlow");
    expect((base.resources as { services: unknown }[])[0].services).toEqual({
      catering: { label: "Catering", mode: "static" },
    });
    expect((base.resources as Record<string, unknown>[])[0]).not.toHaveProperty("calendarId");

    const applied = applyAdminSchemaContent(base, patch);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const room = (applied.document.resources as Record<string, unknown>[])[0];
    expect(room.name).toBe("Room");
    expect(room).not.toHaveProperty("calendarId");
    expect(room.services).toEqual({
      catering: { label: "Catering", mode: "static", descriptionHtml: "<p>new</p>" },
    });
  });
});

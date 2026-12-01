import { describe, expect, it } from "vitest";

import {
  applyAdminSchemaContent,
  contentEditBase,
} from "@/lib/tenant/adminSchemaContent";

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
      training: {
        required: true,
        formId: "form-1",
        infoUrl: "https://training.example",
      },
      services: {
        catering: {
          label: "Catering",
          descriptionHtml: "<p>old catering</p>",
          mode: "static",
          toggle: "optional",
          required: true,
          chartField: { label: "Chart", required: true },
          options: [
            {
              value: "lunch",
              label: "Lunch",
              calendarId: "opt-cal",
              descriptionHtml: "<p>old option</p>",
            },
          ],
        },
        staffing: {
          label: "Staff",
          descriptionHtml: "<p>old staff</p>",
          toggle: "on",
          autoCloseout: true,
          sections: {
            crew: {
              label: "Crew",
              descriptionHtml: "<p>old crew</p>",
              mode: "radio",
              options: [{ value: "cam", label: "Camera", calendarId: "cam-cal" }],
            },
          },
        },
      },
    },
  ],
};

const patch = {
  tenant: {
    name: "New Name",
    contextLabels: { user: "Member" },
  },
  policy: "<p>new policy</p>",
  resourceName: "Space",
  attestations: [{ id: "checklist", html: "<p>new agreement</p>" }],
  emailNotifications: { declined: "nope", requestedUser: "got it" },
  form: {
    alerts: [{ id: "needsApproval", message: "new message", severity: "info" }],
    productionSchedule: {
      label: "Schedule",
      description: "desc",
      templateLink: "https://new.example",
      templateLinkText: "click",
      calendarBannerMessage: "banner",
    },
  },
  calendarConfig: {
    timeSensitiveRequestWarning: {
      message: "hurry",
      policyLink: "https://policy.example/new",
    },
  },
  resources: [
    {
      resourceId: "202",
      name: "Hall",
      training: { infoUrl: "https://training.example/new" },
      services: {
        catering: {
          label: "Food",
          descriptionHtml: "<p>new catering</p>",
          detailsLabel: "Details",
          chartField: { label: "Account", descriptionHtml: "<p>cf</p>" },
          options: [
            {
              value: "lunch",
              label: "Midday",
              descriptionHtml: "<p>new option</p>",
            },
          ],
        },
        staffing: {
          label: "People",
          sections: {
            crew: {
              label: "Team",
              options: [{ value: "cam", label: "Cam" }],
            },
          },
        },
      },
    },
  ],
};

describe("applyAdminSchemaContent", () => {
  it("applies copy changes and leaves structural fields unchanged", () => {
    const snapshot = structuredClone(stored);
    const result = applyAdminSchemaContent(stored, patch);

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
    expect(result.document.resourceName).toBe("Space");
    expect(result.document.approvalFlow).toEqual(stored.approvalFlow);
    expect(result.document.supportPA).toBe(true);
    expect(result.document.origins).toEqual(stored.origins);

    const attestation = (result.document.attestations as { id: string; html: string }[])[0];
    expect(attestation).toEqual({ id: "checklist", html: "<p>new agreement</p>" });

    expect(result.document.emailNotifications).toEqual({
      declined: "nope",
      requestedUser: "got it",
    });

    const form = result.document.form as {
      showBookingType: boolean;
      alerts: Record<string, unknown>[];
      productionSchedule: Record<string, unknown>;
    };
    expect(form.showBookingType).toBe(true);
    expect(form.alerts[0]).toEqual({
      id: "needsApproval",
      slot: "status",
      severity: "info",
      message: "new message",
      when: { autoApproval: "ineligible" },
    });
    expect(form.productionSchedule).toEqual({
      enabled: true,
      requiredAboveHours: 4,
      label: "Schedule",
      description: "desc",
      templateLink: "https://new.example",
      templateLinkText: "click",
      calendarBannerMessage: "banner",
    });

    const calendar = result.document.calendarConfig as {
      startHour: unknown;
      slotUnit: unknown;
      multipleResourceSelect: boolean;
      timeSensitiveRequestWarning: Record<string, unknown>;
    };
    expect(calendar.startHour).toEqual({ student: "09:00:00" });
    expect(calendar.slotUnit).toEqual({ student: 15 });
    expect(calendar.multipleResourceSelect).toBe(false);
    expect(calendar.timeSensitiveRequestWarning).toEqual({
      hours: 48,
      isActive: true,
      message: "hurry",
      policyLink: "https://policy.example/new",
    });

    const room = (result.document.resources as Record<string, unknown>[])[0];
    expect(room.name).toBe("Hall");
    expect(room.resourceId).toBe("202");
    expect(room.calendarId).toBe("cal-202");
    expect(room.calendarIdProd).toBe("cal-202-prod");
    expect(room.capacity).toBe(30);
    expect(room.training).toEqual({
      required: true,
      formId: "form-1",
      infoUrl: "https://training.example/new",
    });

    const services = room.services as {
      catering: Record<string, unknown>;
      staffing: Record<string, unknown>;
    };
    expect(services.catering).toMatchObject({
      label: "Food",
      descriptionHtml: "<p>new catering</p>",
      detailsLabel: "Details",
      mode: "static",
      toggle: "optional",
      required: true,
      chartField: { label: "Account", descriptionHtml: "<p>cf</p>", required: true },
    });
    expect(services.catering.options).toEqual([
      {
        value: "lunch",
        label: "Midday",
        calendarId: "opt-cal",
        descriptionHtml: "<p>new option</p>",
      },
    ]);
    expect(services.staffing).toMatchObject({
      label: "People",
      descriptionHtml: "<p>old staff</p>",
      toggle: "on",
      autoCloseout: true,
    });
    const crew = (services.staffing.sections as { crew: Record<string, unknown> }).crew;
    expect(crew).toMatchObject({
      label: "Team",
      descriptionHtml: "<p>old crew</p>",
      mode: "radio",
    });
    expect(crew.options).toEqual([
      { value: "cam", label: "Cam", calendarId: "cam-cal" },
    ]);
  });

  it("rejects an approval flow", () => {
    const result = applyAdminSchemaContent(stored, {
      approvalFlow: { id: "other" },
      tenant: { name: "Hijacked" },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("approvalFlow");
  });

  it("rejects a resource calendar id", () => {
    const result = applyAdminSchemaContent(stored, {
      resources: [{ resourceId: "202", calendarId: "evil" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("calendarId");
  });

  it("rejects an option calendar id", () => {
    const result = applyAdminSchemaContent(stored, {
      resources: [
        {
          resourceId: "202",
          services: {
            catering: {
              options: [{ value: "lunch", calendarId: "evil" }],
            },
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("calendarId");
  });

  it("rejects adding a resource, an attestation, and a chart field", () => {
    expect(
      applyAdminSchemaContent(stored, {
        resources: [{ resourceId: "999", name: "New room" }],
      }).ok,
    ).toBe(false);
    expect(
      applyAdminSchemaContent(stored, {
        attestations: [{ id: "extra", html: "<p>nope</p>" }],
      }).ok,
    ).toBe(false);
    expect(
      applyAdminSchemaContent(
        {
          resources: [
            {
              resourceId: "202",
              name: "Lecture",
              services: { catering: { label: "Catering" } },
            },
          ],
        },
        {
          resources: [
            {
              resourceId: "202",
              services: { catering: { chartField: { label: "Account" } } },
            },
          ],
        },
      ).ok,
    ).toBe(false);
  });

  it("rejects behavior flags on form, services, and training", () => {
    expect(
      applyAdminSchemaContent(stored, {
        form: { productionSchedule: { enabled: false } },
      }).ok,
    ).toBe(false);
    expect(
      applyAdminSchemaContent(stored, {
        form: { showBookingType: false },
      }).ok,
    ).toBe(false);
    expect(
      applyAdminSchemaContent(stored, {
        resources: [
          {
            resourceId: "202",
            services: { catering: { mode: "hidden" } },
          },
        ],
      }).ok,
    ).toBe(false);
    expect(
      applyAdminSchemaContent(stored, {
        resources: [
          {
            resourceId: "202",
            training: { required: false },
          },
        ],
      }).ok,
    ).toBe(false);
    expect(
      applyAdminSchemaContent(stored, {
        calendarConfig: { startHour: { student: "06:00:00" } },
      }).ok,
    ).toBe(false);
  });

  it("rejects service copy when services are still a string list", () => {
    const result = applyAdminSchemaContent(
      {
        resources: [{ resourceId: "1", name: "Room", services: ["catering"] }],
      },
      {
        resources: [
          { resourceId: "1", services: { catering: { label: "Food" } } },
        ],
      },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("services");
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
    expect((base.form as { alerts: unknown }).alerts).toEqual(
      coerced.form.alerts,
    );
    expect(base.form).not.toHaveProperty("showBookingType");

    const applied = applyAdminSchemaContent(base, patch);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect((applied.document.form as { alerts: { message: string }[] }).alerts[0].message).toBe(
      "edited",
    );
    expect(applied.document).not.toHaveProperty("approvalFlow");
  });

  it("replaces a legacy service list with the coerced object for the edited room", () => {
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
      resources: [{ resourceId: "1", services: { catering: { label: "Food" } } }],
    };
    const base = contentEditBase(raw, coerced, patch);
    expect(base).not.toHaveProperty("approvalFlow");
    const applied = applyAdminSchemaContent(base, patch);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const room = (applied.document.resources as Record<string, unknown>[])[0];
    expect(room.name).toBe("Room");
    expect(room).not.toHaveProperty("calendarId");
    expect(room.services).toEqual({
      catering: { label: "Food", mode: "static" },
    });
  });
});

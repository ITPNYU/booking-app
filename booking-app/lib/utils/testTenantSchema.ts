import { defaultSafetyTrainingInfoUrl } from "@/components/src/constants/safetyTraining";
import {
  defaultResource,
  generateDefaultSchema,
  type Resource,
  type SchemaContextType,
} from "@/components/src/client/routes/components/schemaTypes";

function resource(
  over: Omit<Partial<Resource>, "autoApproval" | "training"> & {
    autoApproval?: Partial<Resource["autoApproval"]>;
    training?: Partial<Resource["training"]>;
  },
): Resource {
  const { autoApproval, training, ...rest } = over;
  const merged: Resource = {
    ...defaultResource,
    ...rest,
    training: {
      ...defaultResource.training,
      ...training,
    },
    autoApproval: {
      ...defaultResource.autoApproval,
      ...autoApproval,
      minHour: {
        ...defaultResource.autoApproval.minHour,
        ...autoApproval?.minHour,
      },
      maxHour: {
        ...defaultResource.autoApproval.maxHour,
        ...autoApproval?.maxHour,
      },
      conditions: {
        ...defaultResource.autoApproval.conditions,
        ...autoApproval?.conditions,
      },
    },
  };
  // Don't inherit defaultResource's placeholder (-1) top-level maxHour/minHour.
  // These fixtures express real limits under `autoApproval`; a top-level
  // maxHour/minHour would shadow them in getBookingHourLimits (which prefers
  // top-level values). Only keep top-level limits when a room sets them
  // explicitly (e.g. room 203).
  if (!("maxHour" in over)) delete merged.maxHour;
  if (!("minHour" in over)) delete merged.minHour;
  return merged;
}

/**
 * Mock tenant schema used in e2e tests when BYPASS_AUTH is enabled.
 * This avoids hitting the real database (Firebase Admin) during test runs.
 */
export function getTestTenantSchema(tenant: string): SchemaContextType {
  if (tenant === "itp") {
    return getItpTestSchema();
  }
  return getMcTestSchema(tenant);
}

function getMcTestSchema(tenant: string): SchemaContextType {
  const base = generateDefaultSchema(tenant === "mc" ? "mc" : tenant);
  return {
    ...base,
    tenant: {
      ...base.tenant,
      name: "Media Commons",
      logo: "/mediaCommonsLogo.svg",
      nameForPolicy: "370J Media Commons",
    },
    policy: "<p>Test policy.</p>",
    mappings: {
      school: {
        "Tisch School of the Arts": [
          "ITP / IMA / Low Res",
          "General Department",
        ],
      },
      program: {
        "ITP / IMA / Low Res": ["ITP", "I_MEDIA_ARTS_UGP", "I_MEDIA_ARTS_LRP", "TIIMA"],
        "General Department": ["GENERAL"],
      },
      role: {
        Student: ["STUDENT"],
        Faculty: ["FACULTY"],
        Staff: ["STAFF"],
      },
    },
    roles: ["Student", "Faculty", "Staff"],
    form: {
      ...base.form,
      // Off so the shared booking-flow helpers don't need to answer it.
      showDepartmentCollaboration: false,
      showNNumber: true,
      showSponsor: true,
      productionSchedule: {
        ...base.form.productionSchedule,
        enabled: true,
      },
      services: {
        showCatering: false,
        showEquipment: false,
        showSecurity: false,
        showSetup: false,
        showStaffing: false,
      },
    },
    attestations: [
      { id: "checklist", html: "<p>Mock checklist agreement.</p>" },
      { id: "resetRoom", html: "<p>Reset room agreement.</p>" },
      { id: "bookingPolicy", html: "<p>Booking policy agreement.</p>" },
    ],
    resources: [
      resource({
        capacity: 30,
        name: "Lecture Hall 202",
        resourceId: "202",
        calendarId: "mock-calendar-202",
        isWalkIn: false,
        autoApproval: { shouldAutoApprove: true },
      }),
      resource({
        capacity: 20,
        name: "Studio 220",
        resourceId: "220",
        calendarId: "mock-calendar-220",
        isWalkIn: true,
        autoApproval: { shouldAutoApprove: false },
      }),
      resource({
        capacity: 25,
        name: "Seminar 203",
        resourceId: "203",
        calendarId: "mock-calendar-203",
        isWalkIn: false,
        maxHour: { ...defaultResource.maxHour, faculty: 0.5 },
        autoApproval: { shouldAutoApprove: false },
      }),
      resource({
        capacity: 15,
        name: "Workshop 230",
        resourceId: "230",
        calendarId: "mock-calendar-230",
        isWalkIn: false,
        training: {
          required: true,
          formId:
            "https://docs.google.com/forms/d/e/e2e-mock-safety-form/viewform",
          infoUrl: defaultSafetyTrainingInfoUrl,
        },
        autoApproval: { shouldAutoApprove: false },
      }),
      // The only room that offers a service: the layout reads this schema on
      // the server, so e2e specs cannot swap in services through page.route.
      resource({
        capacity: 40,
        name: "Event Space 240",
        resourceId: "240",
        calendarId: "mock-calendar-240",
        isWalkIn: false,
        autoApproval: { shouldAutoApprove: false },
        services: {
          catering: {
            label: "Catering",
            descriptionHtml: "<p>Select if you need catering.</p>",
            chartField: { required: true },
          },
        },
      }),
    ],
    origins: {
      VIP: true,
      walkIn: true,
    },
    resourceName: "Room(s)",
    ccEmails: {
      approved: {
        development: "booking-app-devs+approved@itp.nyu.edu",
        staging: "booking-app-devs+approved@itp.nyu.edu",
        production: "booking-app-devs+approved@itp.nyu.edu",
      },
      canceled: {
        development: "booking-app-devs+canceled@itp.nyu.edu",
        staging: "booking-app-devs+canceled@itp.nyu.edu",
        production: "booking-app-devs+canceled@itp.nyu.edu",
      },
      declined: base.ccEmails.declined,
    },
  };
}

function getItpTestSchema(): SchemaContextType {
  const base = generateDefaultSchema("itp");
  return {
    ...base,
    tenant: {
      ...base.tenant,
      name: "ITP",
      logo: "/itpLogo.svg",
      nameForPolicy: "ITP",
    },
    policy: "<p>Test ITP policy.</p>",
    mappings: {
      school: {
        "Tisch School of the Arts": ["ITP / IMA / Low Res"],
      },
      program: {
        "ITP / IMA / Low Res": ["ITP", "I_MEDIA_ARTS_UGP", "I_MEDIA_ARTS_LRP", "TIIMA"],
      },
      role: {
        Student: ["STUDENT"],
        Faculty: ["FACULTY"],
        Admin: ["ADMIN"],
      },
    },
    roles: ["Student", "Faculty", "Admin"],
    form: {
      ...base.form,
      showBookingType: false,
      showNNumber: false,
      showSponsor: false,
      services: {
        showCatering: false,
        showEquipment: false,
        showSecurity: false,
        showSetup: false,
        showStaffing: false,
      },
    },
    attestations: [
      { id: "checklist", html: "<p>ITP checklist agreement.</p>" },
      { id: "bookingPolicy", html: "<p>ITP booking policy agreement.</p>" },
    ],
    resources: [
      resource({
        capacity: 20,
        name: "Room 408",
        resourceId: "408",
        calendarId: "mock-calendar-408",
        isWalkIn: false,
        autoApproval: {
          shouldAutoApprove: true,
          maxHour: { student: 1, faculty: 4, admin: 4 },
          minHour: { student: 0.5, faculty: 0.5, admin: 0.5 },
        },
      }),
      resource({
        capacity: 10,
        name: "Room 410",
        resourceId: "410",
        calendarId: "mock-calendar-410",
        isWalkIn: true,
        autoApproval: {
          shouldAutoApprove: true,
          maxHour: { student: 1, faculty: 4, admin: 4 },
          minHour: { student: 0.5, faculty: 0.5, admin: 0.5 },
        },
      }),
    ],
    origins: {
      VIP: false,
      walkIn: false,
    },
    supportPA: false,
    supportLiaison: false,
    resourceName: "Room(s)",
    ccEmails: {
      approved: {
        development: "booking-app-devs+approved@itp.nyu.edu",
        staging: "booking-app-devs+approved@itp.nyu.edu",
        production: "booking-app-devs+approved@itp.nyu.edu",
      },
      canceled: {
        development: "booking-app-devs+canceled@itp.nyu.edu",
        staging: "booking-app-devs+canceled@itp.nyu.edu",
        production: "booking-app-devs+canceled@itp.nyu.edu",
      },
      declined: base.ccEmails.declined,
    },
  };
}

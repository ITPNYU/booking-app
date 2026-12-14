import { describe, expect, it } from "vitest";
import {
  bookingServicesDisplayForEmail,
  formatServicesDescriptionHtml,
  getBookingServicesByRoom,
  hasBookingServicesDisplay,
} from "@/components/src/utils/bookingServicesDisplay";
import type { ServiceResourceLike } from "@/components/src/utils/resourceServicesUtils";

const screeningRoom: ServiceResourceLike = {
  resourceId: "202",
  name: "Screening Room",
  services: {
    catering: { label: "Catering?", toggle: "optional" },
    equipment: { label: "Equipment", showDetailsField: true },
  },
};

const garage: ServiceResourceLike = {
  resourceId: "103",
  name: "The Garage",
  services: {
    security: {
      label: "Campus Safety",
      mode: "radio",
      options: [
        { value: "willoughby", label: "Willoughby Street Entrance" },
        { value: "main_entrance", label: "Main Entrance" },
      ],
    },
    setup: {
      label: "Room Setup",
      mode: "radio",
      defaultValue: "103_LAYOUT_0",
      options: [
        { value: "103_LAYOUT_0", label: "Standing Room (no chairs) - 91 Standing" },
        {
          value: "103_LAYOUT_1",
          label: "Audience Layout 1 - 44 Seated*",
        },
      ],
    },
    annex: { label: "Auxiliary Spaces" },
  },
};

describe("getBookingServicesByRoom", () => {
  it("groups requested services under each booked room", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "202, 103",
        cateringByRoom: { "202": "yes" },
        chartFieldForCateringByRoom: { "202": "123-456" },
        hireSecurityByRoom: { "103": "willoughby" },
        chartFieldForSecurityByRoom: { "103": "sec-1" },
      },
      [screeningRoom, garage],
    );

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms.map((room) => room.title)).toEqual([
      "202 Screening Room",
      "103 The Garage",
    ]);
    expect(display.rooms[0].rows).toEqual([
      { key: "catering", label: "Catering", value: "Yes", chartField: "123-456" },
    ]);
    expect(display.rooms[1].rows).toEqual([
      {
        key: "security",
        label: "Campus Safety",
        value: "Willoughby Street Entrance",
        chartField: "sec-1",
      },
    ]);
  });

  it("hides empty, no, none, and passive default setup values", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "103, 202",
        roomSetupByRoom: { "103": "103_LAYOUT_0", "202": "no" },
        setupDetailsByRoom: { "202": "none" },
        cateringByRoom: { "202": "no" },
        hireSecurity: "none",
      },
      [screeningRoom, garage],
    );

    expect(hasBookingServicesDisplay(display)).toBe(false);
    expect(display.rooms).toEqual([]);
  });

  it("shows a requested setup option label and skips the room id prefix", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "103",
        roomSetupByRoom: { "103": "103_LAYOUT_1" },
        chartFieldForRoomSetupByRoom: { "103": "cbs-1" },
      },
      [garage],
    );

    expect(display.rooms[0].rows).toEqual([
      {
        key: "setup",
        label: "Room Setup",
        value: "Audience Layout 1 - 44 Seated*",
        chartField: "cbs-1",
      },
    ]);
  });

  it("shows equipment details on the room that requested them", () => {
    const display = getBookingServicesByRoom({
      roomId: "202",
      equipmentServices: "",
      equipmentServicesDetails: "2x SM58 microphones",
      equipmentServicesDetailsByRoom: { "230": "2x SM58 microphones" },
    });

    expect(display.rooms.map((room) => room.roomId)).toEqual(["230"]);
    expect(display.rooms[0].rows).toEqual([
      { key: "equipment", label: "Equipment", value: "2x SM58 microphones" },
    ]);
  });

  it("attributes legacy scalars to a single booked room", () => {
    const display = getBookingServicesByRoom({
      roomId: "202",
      roomSetup: "Standard",
      catering: "yes",
      chartFieldForCatering: "cat-1",
      hireSecurity: "willoughby",
    });

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms).toHaveLength(1);
    expect(display.rooms[0].title).toBe("202");
    expect(display.rooms[0].rows.map((row) => row.key)).toEqual([
      "setup",
      "catering",
      "security",
    ]);
    expect(display.rooms[0].rows.find((row) => row.key === "setup")?.value).toBe(
      "Standard",
    );
    expect(display.rooms[0].rows.find((row) => row.key === "security")?.value).toBe(
      "Willoughby entrance",
    );
  });

  it("fans legacy catering and security onto rooms that offer those services", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "202, 103",
        catering: "yes",
        chartFieldForCatering: "cat-1",
        hireSecurity: "willoughby",
      },
      [screeningRoom, garage],
    );

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms.map((room) => room.roomId)).toEqual(["202", "103"]);
    expect(display.rooms[0].rows).toEqual([
      { key: "catering", label: "Catering", value: "Yes", chartField: "cat-1" },
    ]);
    expect(display.rooms[1].rows).toEqual([
      {
        key: "security",
        label: "Campus Safety",
        value: "Willoughby Street Entrance",
      },
    ]);
  });

  it("does not fan legacy catering onto leftover rooms from unrelated maps", () => {
    const leftoverRoom: ServiceResourceLike = {
      resourceId: "230",
      name: "Black Box",
      services: {
        catering: { label: "Catering?", toggle: "optional" },
        cleaning: { label: "Cleaning", toggle: "optional" },
        setup: { label: "Room Setup" },
      },
    };
    const display = getBookingServicesByRoom(
      {
        roomId: "202, 103",
        catering: "yes",
        chartFieldForCatering: "cat-1",
        cleaningService: "yes",
        hireSecurity: "willoughby",
        roomSetupByRoom: { "230": "Theater" },
      },
      [screeningRoom, garage, leftoverRoom],
    );

    expect(display.rooms.map((room) => room.roomId)).toEqual([
      "202",
      "103",
      "230",
    ]);
    expect(display.rooms[0].rows).toEqual([
      { key: "catering", label: "Catering", value: "Yes", chartField: "cat-1" },
    ]);
    expect(display.rooms[1].rows).toEqual([
      {
        key: "security",
        label: "Campus Safety",
        value: "Willoughby Street Entrance",
      },
    ]);
    expect(display.rooms[2].rows).toEqual([
      { key: "setup", label: "Room Setup", value: "Theater" },
    ]);
    expect(display.bookingLevel.map((row) => row.key)).toEqual(["cleaning"]);
  });

  it("shows multi-room setup, equipment, and staffing once at booking level", () => {
    const staffingRoom: ServiceResourceLike = {
      resourceId: "202",
      name: "Screening Room",
      services: {
        staffing: { label: "Staffing" },
        catering: { label: "Catering?", toggle: "optional" },
      },
    };
    const display = getBookingServicesByRoom(
      {
        roomId: "202, 103",
        roomSetup: "Standard",
        equipmentServicesDetails: "2x SM58 microphones",
        staffingServices: "AUDIO_TECH_103",
        staffingServicesDetails: "Need an A1",
        catering: "yes",
      },
      [staffingRoom, garage],
    );

    expect(display.bookingLevel.map((row) => row.key)).toEqual([
      "setup",
      "equipment",
    ]);
    expect(display.bookingLevel.find((row) => row.key === "setup")?.value).toBe(
      "Standard",
    );
    expect(
      display.bookingLevel.find((row) => row.key === "equipment")?.value,
    ).toBe("2x SM58 microphones");
    expect(display.rooms.map((room) => room.roomId)).toEqual(["202"]);
    expect(display.rooms[0].rows.map((row) => row.key)).toEqual([
      "staffing",
      "catering",
    ]);
    expect(display.rooms[0].rows.find((row) => row.key === "staffing")?.value).toContain(
      "Need an A1",
    );
  });

  it("keeps legacy catering at booking level when no room offers that service", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      catering: "yes",
      chartFieldForCatering: "cat-1",
      hireSecurity: "willoughby",
    });

    expect(display.rooms).toEqual([]);
    expect(display.bookingLevel.map((row) => row.key)).toEqual([
      "catering",
      "security",
    ]);
    expect(display.bookingLevel[0]).toMatchObject({
      value: "Yes",
      chartField: "cat-1",
    });
  });

  it("shows annex selections under the parent room without a roomId prefix", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "103",
        annexByRoom: { "103": ["202GR"] },
      },
      [
        garage,
        {
          resourceId: "202GR",
          name: "Garage Green Room",
          parentResourceId: "103",
        },
      ],
    );

    expect(display.rooms[0].rows).toEqual([
      {
        key: "annex",
        label: "Auxiliary Spaces",
        value: "202GR Garage Green Room",
      },
    ]);
  });

  it("keeps tenant-schema rooms when a later fallback repeats the same id", () => {
    const staleFallback: ServiceResourceLike = {
      resourceId: "103",
      services: {
        setup: {
          label: "Room Setup",
          mode: "radio",
          options: [
            { value: "103_LAYOUT_1", label: "STALE HARDCODED LAYOUT" },
          ],
        },
        security: { label: "Campus Safety" },
      },
    };
    const display = getBookingServicesByRoom(
      {
        roomId: "103",
        roomSetupByRoom: { "103": "103_LAYOUT_1" },
        hireSecurityByRoom: { "103": "willoughby" },
        annexByRoom: { "103": ["202GR"] },
      },
      [
        garage,
        {
          resourceId: "202GR",
          name: "Garage Green Room",
          parentResourceId: "103",
        },
        staleFallback,
      ],
    );

    expect(display.rooms[0].title).toBe("103 The Garage");
    expect(display.rooms[0].rows.find((row) => row.key === "setup")?.value).toBe(
      "Audience Layout 1 - 44 Seated*",
    );
    expect(
      display.rooms[0].rows.find((row) => row.key === "security")?.value,
    ).toBe("Willoughby Street Entrance");
  });

  it("shows staffing on the first staffing-capable room and media on every booked room", () => {
    const staffingRoom: ServiceResourceLike = {
      resourceId: "202",
      name: "Screening Room",
      services: { staffing: { label: "Staffing" } },
    };
    const display = getBookingServicesByRoom(
      {
        roomId: "103, 202",
        staffingServices: "AUDIO_TECH_103",
        staffingServicesDetails: "Need an A1",
        mediaServices: "Checkout Equipment",
      },
      [garage, staffingRoom],
    );

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms.map((room) => room.roomId)).toEqual(["103", "202"]);
    expect(display.rooms[0].rows.map((row) => row.key)).toEqual(["media"]);
    expect(display.rooms[1].rows.map((row) => row.key)).toEqual([
      "staffing",
      "media",
    ]);
    expect(display.rooms[1].rows[0].value).toContain("Need an A1");
    expect(display.rooms[0].rows[0].value).toBe("Checkout Equipment");
  });

  it("does not copy staffing onto later rooms that also offer it", () => {
    const garageStaffing: ServiceResourceLike = {
      resourceId: "103",
      name: "The Garage",
      services: { staffing: { label: "Staffing" } },
    };
    const studioStaffing: ServiceResourceLike = {
      resourceId: "230",
      name: "SAI Studio",
      services: { staffing: { label: "Staffing" } },
    };
    const display = getBookingServicesByRoom(
      {
        roomId: "103, 230",
        staffingServices: "AUDIO_TECH_A1",
      },
      [garageStaffing, studioStaffing],
    );

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms.map((room) => room.roomId)).toEqual(["103"]);
    expect(display.rooms[0].rows).toEqual([
      { key: "staffing", label: "Staffing", value: "AUDIO_TECH_A1" },
    ]);
  });

  it("shows staffing at booking level when no booked room offers it", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "202, 103",
        staffingServices: "AUDIO_TECH_103",
      },
      [screeningRoom, garage],
    );

    expect(display.rooms).toEqual([]);
    expect(display.bookingLevel).toEqual([
      { key: "staffing", label: "Staffing", value: "(Garage 103) Request an audio technician" },
    ]);
  });

  it("does not repeat Checkout Equipment as media when equipment already has it", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      equipmentServices: "Checkout Equipment",
      mediaServices: "Checkout Equipment",
    });

    expect(display.bookingLevel.map((row) => row.key)).toEqual(["equipment"]);
    expect(display.bookingLevel[0].value).toBe("Checkout Equipment");
    expect(display.rooms).toEqual([]);
  });

  it("keeps media options that are not already shown as equipment", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      equipmentServices: "Checkout Equipment",
      mediaServices:
        "Checkout Equipment, (Garage 103) Request an audio technician",
    });

    expect(display.bookingLevel.map((row) => row.key)).toEqual(["equipment"]);
    expect(display.rooms).toHaveLength(2);
    expect(display.rooms[0].rows).toEqual([
      {
        key: "media",
        label: "Media Service",
        value: "(Garage 103) Request an audio technician",
      },
    ]);
  });

  it("does not show leftover furnishings details without a yes", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      furnishingsDetails: "2 tables",
    });

    expect(
      display.bookingLevel.find((row) => row.key === "furnishings"),
    ).toBeUndefined();
    expect(display.rooms).toEqual([]);
  });

  it("does not show furnishings details when every room is no", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      furnishingsByRoom: { "202": "no", "103": "no" },
      furnishingsDetails: "2 tables",
      furnishingsDetailsByRoom: { "202": "2 tables" },
    });

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms).toEqual([]);
  });

  it("shows furnishings on the room that requested them", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      furnishingsByRoom: { "202": "yes", "103": "no" },
      furnishingsDetailsByRoom: { "202": "2 tables" },
      furnishingsDetails: "2 tables",
    });

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms.map((room) => room.roomId)).toEqual(["202"]);
    expect(display.rooms[0].rows).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "2 tables",
      },
    ]);
  });

  it("attaches a shared furnishings description to the only yes room", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      furnishingsByRoom: { "202": "yes", "103": "no" },
      furnishingsDetails: "2 tables",
    });

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms.map((room) => room.roomId)).toEqual(["202"]);
    expect(display.rooms[0].rows).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "2 tables",
      },
    ]);
  });

  it("keeps shared furnishings details at booking level for legacy multi-room requests", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      furnishingsByRoom: { "202": "yes", "103": "yes" },
      furnishingsDetails: "2 round tables for 202, chairs for 103",
    });

    expect(display.bookingLevel).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "2 round tables for 202, chairs for 103",
      },
    ]);
    expect(display.rooms.map((room) => room.roomId)).toEqual(["202", "103"]);
    expect(display.rooms[0].rows).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "Yes",
      },
    ]);
    expect(display.rooms[1].rows).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "Yes",
      },
    ]);
  });

  it("does not duplicate furnishings details at booking level when rooms have their own", () => {
    const display = getBookingServicesByRoom({
      roomId: "202, 103",
      furnishingsByRoom: { "202": "yes", "103": "yes" },
      furnishingsDetailsByRoom: {
        "202": "2 tables",
        "103": "chairs",
      },
      furnishingsDetails: "2 tables; chairs",
    });

    expect(display.bookingLevel).toEqual([]);
    expect(display.rooms[0].rows).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "2 tables",
      },
    ]);
    expect(display.rooms[1].rows).toEqual([
      {
        key: "furnishings",
        label: "Additional Event Furniture",
        value: "chairs",
      },
    ]);
  });
});

describe("bookingServicesDisplayForEmail", () => {
  const mixed: ReturnType<typeof getBookingServicesByRoom> = {
    bookingLevel: [{ key: "setup", label: "Room Setup", value: "Standard" }],
    rooms: [
      {
        roomId: "202",
        title: "202 Screening Room",
        rows: [{ key: "equipment", label: "Equipment", value: "Camera" }],
      },
      {
        roomId: "103",
        title: "103 The Garage",
        rows: [
          {
            key: "annex",
            label: "Auxiliary Spaces",
            value: "202GR Garage Green Room",
          },
          { key: "catering", label: "Catering", value: "Yes" },
        ],
      },
    ],
  };

  it("keeps the full display for non-ITP tenants", () => {
    expect(bookingServicesDisplayForEmail(mixed, "mc")).toEqual(mixed);
  });

  it("keeps only annex rows for ITP so auxiliary spaces are not dropped", () => {
    const filtered = bookingServicesDisplayForEmail(mixed, "itp");
    expect(filtered.bookingLevel).toEqual([]);
    expect(filtered.rooms).toEqual([
      {
        roomId: "103",
        title: "103 The Garage",
        rows: [
          {
            key: "annex",
            label: "Auxiliary Spaces",
            value: "202GR Garage Green Room",
          },
        ],
      },
    ]);
    expect(hasBookingServicesDisplay(filtered)).toBe(true);
  });

  it("hides the Services block for ITP when nothing but non-annex services were requested", () => {
    const equipmentOnly = bookingServicesDisplayForEmail(
      {
        bookingLevel: [],
        rooms: [
          {
            roomId: "371",
            title: "371",
            rows: [{ key: "equipment", label: "Equipment", value: "Camera" }],
          },
        ],
      },
      "itp",
    );
    expect(hasBookingServicesDisplay(equipmentOnly)).toBe(false);
  });
});

describe("formatServicesDescriptionHtml", () => {
  it("renders booking-level rows then a heading and list per room", () => {
    const html = formatServicesDescriptionHtml({
      bookingLevel: [
        { key: "setup", label: "Room Setup", value: "Standard" },
      ],
      rooms: [
        {
          roomId: "202",
          title: "202 Screening Room",
          rows: [
            {
              key: "catering",
              label: "Catering",
              value: "Yes",
              chartField: "123-456",
            },
          ],
        },
      ],
    });

    expect(html).toContain("<h3>Services</h3>");
    expect(html).toContain("<strong>Room Setup:</strong> Standard");
    expect(html).toContain("<h4>202 Screening Room</h4>");
    expect(html).toContain("<strong>Catering:</strong> Yes<br>123-456");
  });

  it("returns an empty string when nothing was requested", () => {
    expect(
      formatServicesDescriptionHtml({ bookingLevel: [], rooms: [] }),
    ).toBe("");
  });

  it("renders staffing once under the first staffing-capable room", () => {
    const display = getBookingServicesByRoom(
      {
        roomId: "103, 230",
        staffingServices: "AUDIO_TECH_A1",
      },
      [
        {
          resourceId: "103",
          name: "The Garage",
          services: { staffing: { label: "Staffing" } },
        },
        {
          resourceId: "230",
          name: "SAI Studio",
          services: { staffing: { label: "Staffing" } },
        },
      ],
    );
    const html = formatServicesDescriptionHtml(display);

    expect(html.match(/<strong>Staffing:<\/strong>/g)).toHaveLength(1);
    expect(html).toContain("<h4>103 The Garage</h4>");
    expect(html).not.toContain("<h4>230 SAI Studio</h4>");
  });

  describe("staffing label comes from the booked room (#1728)", () => {
    const audioStaffing = (a1Label: string, diyLabel: string) => ({
      staffing: {
        label: "Staffing",
        sections: {
          audio: {
            label: "Audio",
            mode: "radio" as const,
            options: [
              { value: "AUDIO_TECH_DIY", label: diyLabel },
              { value: "AUDIO_TECH_A1", label: a1Label },
            ],
          },
        },
      },
    });
    const garageA1: ServiceResourceLike = {
      resourceId: "103",
      name: "The Garage",
      services: audioStaffing(
        "Audio Tech - A1 Live Sound Engineer*",
        "No Technician / Plug & Play AV",
      ),
    };
    const studioA1: ServiceResourceLike = {
      resourceId: "230",
      name: "SAI Studio",
      services: audioStaffing(
        "Audio Tech - Recording Engineer*",
        "No Technician / Plug & Play Audio",
      ),
    };
    // 230 sits before 103 in the production schema.
    const schemaOrder = [studioA1, garageA1];

    const staffingValue = (
      booking: { roomId: string; staffingServices: string },
      resources: ServiceResourceLike[] = schemaOrder,
    ) =>
      getBookingServicesByRoom(booking, resources)
        .rooms.flatMap((room) => room.rows)
        .find((row) => row.key === "staffing")?.value;

    it("shows the 103 label on a 103 booking even though 230 comes first", () => {
      expect(
        staffingValue({ roomId: "103", staffingServices: "AUDIO_TECH_A1" }),
      ).toBe("Audio Tech - A1 Live Sound Engineer*");
      expect(
        staffingValue({ roomId: "103", staffingServices: "AUDIO_TECH_DIY" }),
      ).toBe("No Technician / Plug & Play AV");
    });

    it("shows the 230 label on a 230 booking whatever the schema order", () => {
      for (const resources of [schemaOrder, [garageA1, studioA1]]) {
        expect(
          staffingValue(
            { roomId: "230", staffingServices: "AUDIO_TECH_A1" },
            resources,
          ),
        ).toBe("Audio Tech - Recording Engineer*");
      }
    });

    it("uses the first booked room when several booked rooms define the value", () => {
      expect(
        staffingValue({ roomId: "103, 230", staffingServices: "AUDIO_TECH_A1" }),
      ).toBe("Audio Tech - A1 Live Sound Engineer*");
    });

    it("falls back to another room when the booked room no longer has the value", () => {
      const garageWithoutA1: ServiceResourceLike = {
        ...garageA1,
        services: {
          staffing: {
            label: "Staffing",
            sections: {
              audio: {
                label: "Audio",
                mode: "radio",
                options: [
                  { value: "AUDIO_TECH_DIY", label: "No Technician" },
                ],
              },
            },
          },
        },
      };
      expect(
        staffingValue(
          { roomId: "103", staffingServices: "AUDIO_TECH_A1" },
          [studioA1, garageWithoutA1],
        ),
      ).toBe("Audio Tech - Recording Engineer*");
    });

    it("carries the booked room's label into the calendar description", () => {
      const html = formatServicesDescriptionHtml(
        getBookingServicesByRoom(
          { roomId: "103", staffingServices: "AUDIO_TECH_A1" },
          schemaOrder,
        ),
      );
      expect(html).toContain("Audio Tech - A1 Live Sound Engineer*");
      expect(html).not.toContain("Recording Engineer");
    });
  });
});

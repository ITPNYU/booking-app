import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { PagePermission } from "@/components/src/types";

const mockServerGetDocumentById = vi.fn();
const mockServerSaveDataToFirestoreWithId = vi.fn();
const mockFirestoreSet = vi.fn();
const mockFirestoreDoc = vi.fn(() => ({ set: mockFirestoreSet }));
const mockFirestoreCollection = vi.fn(() => ({ doc: mockFirestoreDoc }));
const mockRequireSession = vi.fn();
const mockResolveCallerRole = vi.fn();

vi.mock("@/lib/firebase/server/adminDb", () => ({
  serverGetDocumentById: (...args: unknown[]) =>
    mockServerGetDocumentById(...args),
  serverSaveDataToFirestoreWithId: (...args: unknown[]) =>
    mockServerSaveDataToFirestoreWithId(...args),
}));

vi.mock("@/lib/firebase/server/firebaseAdmin", () => ({
  default: {
    firestore: () => ({
      collection: mockFirestoreCollection,
    }),
  },
}));

vi.mock("@/lib/api/requireSession", () => ({
  requireSession: (...args: unknown[]) => mockRequireSession(...args),
}));

vi.mock("@/lib/api/authz", () => ({
  resolveCallerRole: (...args: unknown[]) => mockResolveCallerRole(...args),
}));

import { PUT } from "@/app/api/tenantSchema/[tenant]/content/route";

const params = Promise.resolve({ tenant: "mc" });
const session = { email: "admin@nyu.edu", netId: "admin" };

const stored = {
  tenantId: "mc",
  tenant: { name: "Media Commons", logo: "", nameForPolicy: "MC" },
  supportPA: true,
  resources: [
    { resourceId: "1", name: "Room 1", calendarId: "secret-cal", capacity: 4 },
  ],
};

const createRequest = (body?: unknown) =>
  new NextRequest("http://localhost:3000/api/tenantSchema/mc/content", {
    method: "PUT",
    headers: new Headers({ "Content-Type": "application/json" }),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireSession.mockResolvedValue(session);
  mockResolveCallerRole.mockResolvedValue(PagePermission.ADMIN);
  mockServerGetDocumentById.mockResolvedValue(stored);
  mockFirestoreSet.mockResolvedValue(undefined);
  mockServerSaveDataToFirestoreWithId.mockResolvedValue(undefined);
});

describe("PUT /api/tenantSchema/[tenant]/content", () => {
  it("returns 401 when unauthenticated", async () => {
    mockRequireSession.mockResolvedValue(null);

    const response = await PUT(createRequest({ tenant: { name: "New" } }), {
      params,
    });

    expect(response.status).toBe(401);
    expect(mockServerSaveDataToFirestoreWithId).not.toHaveBeenCalled();
  });

  it("returns 403 for a caller who is not an admin", async () => {
    mockResolveCallerRole.mockResolvedValue(PagePermission.LIAISON);

    const response = await PUT(createRequest({ tenant: { name: "New" } }), {
      params,
    });
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toBe("Admin permission required");
    expect(mockServerSaveDataToFirestoreWithId).not.toHaveBeenCalled();
  });

  it("returns 400 and writes nothing when the patch includes approvalFlow", async () => {
    const response = await PUT(
      createRequest({
        approvalFlow: { id: "other" },
        tenant: { name: "Hijacked" },
      }),
      { params },
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain("approvalFlow");
    expect(mockServerSaveDataToFirestoreWithId).not.toHaveBeenCalled();
    expect(mockFirestoreSet).not.toHaveBeenCalled();
  });

  it("returns 400 and writes nothing for a development copy or an alert slot", async () => {
    const development = await PUT(
      createRequest({ ccEmails: { approved: { development: "dev@nyu.edu" } } }),
      { params },
    );
    expect(development.status).toBe(400);
    expect((await development.json()).error).toContain("development");

    const slot = await PUT(
      createRequest({
        form: { alerts: [{ id: "needsApproval", slot: "notice" }] },
      }),
      { params },
    );
    expect(slot.status).toBe(400);
    expect((await slot.json()).error).toContain("slot");
    expect(mockServerSaveDataToFirestoreWithId).not.toHaveBeenCalled();
    expect(mockFirestoreSet).not.toHaveBeenCalled();
  });

  it("saves a room name and keeps the stored calendar id", async () => {
    const response = await PUT(
      createRequest({
        tenant: { name: "Updated" },
        resources: [{ resourceId: "1", name: "Hall", calendarId: "cal-new" }],
        loadedResourceIds: ["1"],
      }),
      { params },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.backupCreated).toBe(true);
    expect(mockFirestoreCollection).toHaveBeenCalledWith("tenantSchemaBackup");
    expect(mockServerSaveDataToFirestoreWithId).toHaveBeenCalledWith(
      "tenantSchema",
      "mc",
      expect.objectContaining({
        tenantId: "mc",
        supportPA: true,
        tenant: expect.objectContaining({
          name: "Updated",
          nameForPolicy: "MC",
        }),
        resources: [{ resourceId: "1", name: "Hall", calendarId: "secret-cal", capacity: 4 }],
      }),
    );
    const saved = mockServerSaveDataToFirestoreWithId.mock.calls[0][2] as {
      adminFields?: unknown;
    };
    expect(saved.adminFields).toBeUndefined();
  });

  it("keeps a room that was added after the page loaded", async () => {
    mockServerGetDocumentById.mockResolvedValue({
      ...stored,
      resources: [
        { resourceId: "1", name: "Room 1", calendarId: "secret-cal", capacity: 4 },
        { resourceId: "2", name: "Added", calendarId: "cal-2", capacity: 6 },
      ],
    });

    const response = await PUT(
      createRequest({
        policy: "<p>Rules</p>",
        resources: [{ resourceId: "1", name: "Hall" }],
        loadedResourceIds: ["1"],
      }),
      { params },
    );

    expect(response.status).toBe(200);
    expect(mockServerSaveDataToFirestoreWithId).toHaveBeenCalledWith(
      "tenantSchema",
      "mc",
      expect.objectContaining({
        resources: [
          { resourceId: "1", name: "Hall", calendarId: "secret-cal", capacity: 4 },
          { resourceId: "2", name: "Added", calendarId: "cal-2", capacity: 6 },
        ],
      }),
    );
    const saved = mockServerSaveDataToFirestoreWithId.mock.calls[0][2] as {
      loadedResourceIds?: unknown;
    };
    expect(saved.loadedResourceIds).toBeUndefined();
  });

  it("returns 400 and writes nothing when a room list omits the ids the page loaded", async () => {
    const response = await PUT(
      createRequest({ resources: [{ resourceId: "1", name: "Hall" }] }),
      { params },
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain("Refresh the page");
    expect(mockServerSaveDataToFirestoreWithId).not.toHaveBeenCalled();
  });

  it("allows approvalFlow only when the stored list grants it", async () => {
    mockServerGetDocumentById.mockResolvedValue({
      ...stored,
      adminFields: [{ path: "approvalFlow" }],
    });

    const response = await PUT(
      createRequest({ approvalFlow: { id: "other" } }),
      { params },
    );

    expect(response.status).toBe(200);
    expect(mockServerSaveDataToFirestoreWithId).toHaveBeenCalledWith(
      "tenantSchema",
      "mc",
      expect.objectContaining({
        approvalFlow: { id: "other" },
        supportPA: true,
        adminFields: [{ path: "approvalFlow" }],
      }),
    );
  });

  it("allows a super admin", async () => {
    mockResolveCallerRole.mockResolvedValue(PagePermission.SUPER_ADMIN);

    const response = await PUT(createRequest({ policy: "<p>Rules</p>" }), {
      params,
    });

    expect(response.status).toBe(200);
    expect(mockServerSaveDataToFirestoreWithId).toHaveBeenCalledWith(
      "tenantSchema",
      "mc",
      expect.objectContaining({ policy: "<p>Rules</p>", supportPA: true }),
    );
  });

  it("returns 404 when the schema document is missing", async () => {
    mockServerGetDocumentById.mockResolvedValue(null);

    const response = await PUT(createRequest({ tenant: { name: "New" } }), {
      params,
    });

    expect(response.status).toBe(404);
    expect(mockServerSaveDataToFirestoreWithId).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid tenant", async () => {
    const response = await PUT(createRequest({ tenant: { name: "New" } }), {
      params: Promise.resolve({ tenant: "invalid_tenant" }),
    });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain("Invalid tenant");
    expect(mockRequireSession).not.toHaveBeenCalled();
  });
});

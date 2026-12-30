import { SchemaProvider } from "@/components/src/client/routes/components/SchemaProvider";
import { generateDefaultSchema } from "@/components/src/client/routes/components/schemaTypes";
import BookingContentSettings from "@/components/src/client/routes/admin/components/BookingContentSettings";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useParams: () => ({ tenant: "mc" }),
}));

const schema = {
  ...generateDefaultSchema("mc"),
  tenant: {
    ...generateDefaultSchema("mc").tenant,
    name: "Media Commons",
    nameForPolicy: "370J",
  },
  approvalFlow: { id: "mc-flow", initial: "start", states: { start: {} } },
  resources: [
    {
      resourceId: "202",
      name: "Lecture Hall",
      calendarId: "secret-cal",
      capacity: 30,
      services: {
        catering: {
          label: "Catering",
          descriptionHtml: "<p>Food</p>",
          mode: "static",
          chartField: { label: "Account", required: true },
        },
      },
    },
  ],
};

describe("BookingContentSettings", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, backupCreated: true }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => schema,
        };
      }),
    );
  });

  it("edits granted fields and saves the stored paths", async () => {
    const user = userEvent.setup();
    render(
      <SchemaProvider value={schema as never}>
        <BookingContentSettings />
      </SchemaProvider>,
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled(),
    );

    expect(screen.getByRole("heading", { name: "Tenant Customization" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Attestations" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await user.click(screen.getByRole("button", { name: "Policy" }));
    expect(
      screen.getByText("Public booking policy shown on the landing page. HTML."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Slot")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Development")).not.toBeInTheDocument();
    expect(screen.queryByText("approvalFlow")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tenant" }));
    await user.click(screen.getByRole("button", { name: "Resources" }));
    await user.click(screen.getByRole("button", { name: "Lecture Hall" }));

    expect(screen.queryByLabelText("Calendar id")).not.toBeInTheDocument();
    expect(screen.queryByText("Chart field")).not.toBeInTheDocument();
    const names = screen.getAllByLabelText("Name");
    expect(names[0]).toHaveValue("Media Commons");
    expect(names[1]).toHaveValue("Lecture Hall");

    await user.clear(names[0]);
    await user.type(names[0], "Commons");
    await user.clear(names[1]);
    await user.type(names[1], "Hall");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(fetch).toHaveBeenCalledWith(
      "/api/tenantSchema/mc/content",
      expect.objectContaining({ method: "PUT" }),
    );
    const put = vi
      .mocked(fetch)
      .mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === "PUT");
    const body = JSON.parse(String((put?.[1] as RequestInit).body));
    expect(body.loadedResourceIds).toEqual(["202"]);
    expect(body.tenant.name).toBe("Commons");
    expect(body.resources[0]).toMatchObject({
      resourceId: "202",
      name: "Hall",
      capacity: 30,
      services: {
        catering: expect.objectContaining({
          descriptionHtml: "<p>Food</p>",
          mode: "static",
        }),
      },
    });
    expect(body.resources[0].calendarId).toBeUndefined();
    expect(body.resources[0].services.catering.label).toBeUndefined();
    expect(body.resources[0].services.catering.chartField).toBeUndefined();
    expect(body.approvalFlow).toBeUndefined();
    expect(body.adminFields).toBeUndefined();
    expect(body.form.alerts[0].slot).toBeUndefined();
    expect(body.ccEmails?.approved?.development).toBeUndefined();
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });
});

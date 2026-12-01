import { SchemaProvider } from "@/components/src/client/routes/components/SchemaProvider";
import { generateDefaultSchema } from "@/components/src/client/routes/components/schemaTypes";
import BookingContentSettings from "@/components/src/client/routes/admin/components/BookingContentSettings";
import { render, screen } from "@testing-library/react";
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
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ success: true, backupCreated: true }),
      })),
    );
  });

  it("edits copy fields and saves only the allowlisted patch", async () => {
    const user = userEvent.setup();
    render(
      <SchemaProvider value={schema as never}>
        <BookingContentSettings />
      </SchemaProvider>,
    );

    expect(screen.getByLabelText("Tenant name")).toHaveValue("Media Commons");
    expect(screen.queryByDisplayValue("secret-cal")).not.toBeInTheDocument();
    expect(screen.queryByText("approvalFlow")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Capacity")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Rooms" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Lecture Hall");
    expect(screen.getByText("Catering")).toBeInTheDocument();
    expect(screen.queryByText("Staffing")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Chart field label")).toHaveValue("Account");
    expect(screen.queryByLabelText(/required/i)).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Tenant name"));
    await user.type(screen.getByLabelText("Tenant name"), "Commons");
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Hall");
    await user.click(screen.getAllByRole("button", { name: "Save" })[0]);

    expect(fetch).toHaveBeenCalledWith(
      "/api/tenantSchema/mc/content",
      expect.objectContaining({ method: "PUT" }),
    );
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    const body = JSON.parse(String(init.body));
    expect(body.tenant.name).toBe("Commons");
    expect(body.resources[0]).toMatchObject({
      resourceId: "202",
      name: "Hall",
      services: {
        catering: expect.objectContaining({
          label: "Catering",
          chartField: { label: "Account" },
        }),
      },
    });
    expect(body.resources[0].calendarId).toBeUndefined();
    expect(body.resources[0].capacity).toBeUndefined();
    expect(body.resources[0].services.catering.mode).toBeUndefined();
    expect(body.resources[0].services.catering.chartField.required).toBeUndefined();
    expect(body.approvalFlow).toBeUndefined();
    expect(await screen.findAllByText("Saved.")).toHaveLength(2);
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SchemaValueFields } from "@/components/src/client/routes/super/schemaResourceFields";

describe("schema editor newUi field", () => {
  it("offers the three flag values as a select", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SchemaValueFields fieldKey="newUi" value="off" onChange={onChange} />,
    );

    await user.click(screen.getByRole("combobox", { name: "New UI" }));
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["off", "requester", "all"]);

    await user.click(screen.getByRole("option", { name: "requester" }));
    expect(onChange).toHaveBeenCalledWith("requester");
  });

  it("shows a stored value outside the enum as text so it can be fixed", () => {
    render(
      <SchemaValueFields fieldKey="newUi" value="beta" onChange={vi.fn()} />,
    );
    expect(screen.getByRole("textbox", { name: "New UI" })).toHaveValue("beta");
  });
});

import { render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import UiSwitch from "../../components/src/client/routes/booking-v2/UiSwitch";
import { useUiVersion } from "../../components/src/client/routes/booking-v2/useUiVersion";
import {
  SchemaProvider,
  generateDefaultSchema,
  type SchemaContextType,
} from "../../components/src/client/routes/components/SchemaProvider";

function schemaWith(newUi: unknown): SchemaContextType {
  return { ...generateDefaultSchema("itp"), newUi } as SchemaContextType;
}

function renderSwitch(
  newUi: unknown,
  surface: "requester" | "staff",
  v2: ReactNode = <p>new screen</p>,
) {
  return render(
    <SchemaProvider value={schemaWith(newUi)}>
      <UiSwitch surface={surface} current={<p>current screen</p>} v2={v2} />
    </SchemaProvider>,
  );
}

function expectCurrent() {
  expect(screen.getByText("current screen")).toBeInTheDocument();
  expect(screen.queryByText("new screen")).not.toBeInTheDocument();
}

function expectV2() {
  expect(screen.getByText("new screen")).toBeInTheDocument();
  expect(screen.queryByText("current screen")).not.toBeInTheDocument();
}

describe("UiSwitch", () => {
  it("renders current when the flag is off", () => {
    renderSwitch("off", "requester");
    expectCurrent();
  });

  it("renders current when the tenant schema has no flag", () => {
    renderSwitch(undefined, "requester");
    expectCurrent();
  });

  it("renders current when the flag has an unknown value", () => {
    renderSwitch("beta", "requester");
    expectCurrent();
  });

  it("renders current outside a SchemaProvider", () => {
    render(
      <UiSwitch
        surface="requester"
        current={<p>current screen</p>}
        v2={<p>new screen</p>}
      />,
    );
    expectCurrent();
  });

  it("renders v2 on a requester surface when the flag is requester", () => {
    renderSwitch("requester", "requester");
    expectV2();
  });

  it("renders current on a staff surface when the flag is requester", () => {
    renderSwitch("requester", "staff");
    expectCurrent();
  });

  it("renders v2 on both surfaces when the flag is all", () => {
    const requester = renderSwitch("all", "requester");
    expectV2();
    requester.unmount();

    renderSwitch("all", "staff");
    expectV2();
  });

  it("renders current when the flag is on but no v2 screen is passed", () => {
    render(
      <SchemaProvider value={schemaWith("all")}>
        <UiSwitch surface="requester" current={<p>current screen</p>} />
      </SchemaProvider>,
    );
    expectCurrent();
  });

  it("renders current when v2 is null", () => {
    renderSwitch("all", "requester", null);
    expectCurrent();
  });
});

describe("useUiVersion", () => {
  const versionFor = (newUi: unknown, surface: "requester" | "staff") =>
    renderHook(() => useUiVersion(surface), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SchemaProvider value={schemaWith(newUi)}>{children}</SchemaProvider>
      ),
    }).result.current;

  it("reads the flag from the tenant schema context", () => {
    expect(versionFor("off", "requester")).toBe("current");
    expect(versionFor("requester", "requester")).toBe("v2");
    expect(versionFor("requester", "staff")).toBe("current");
    expect(versionFor("all", "staff")).toBe("v2");
  });

  it("is current with the default schema", () => {
    expect(renderHook(() => useUiVersion("requester")).result.current).toBe(
      "current",
    );
  });
});

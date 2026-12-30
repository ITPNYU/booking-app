"use client";

import type { ReactNode } from "react";

import type { UiSurface } from "./resolveUiVersion";
import { useUiVersion } from "./useUiVersion";

type Props = {
  surface: UiSurface;
  /** The screen in use today. */
  current: ReactNode;
  /** The redesigned screen. Until one is passed, `current` always renders. */
  v2?: ReactNode;
};

/** Renders `v2` when the tenant's `newUi` flag covers `surface`, else `current`. */
export default function UiSwitch({ surface, current, v2 }: Props) {
  const version = useUiVersion(surface);
  return <>{version === "v2" ? (v2 ?? current) : current}</>;
}

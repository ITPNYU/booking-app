"use client";

import { useTenantSchema } from "../components/SchemaProvider";
import {
  resolveUiVersion,
  type UiSurface,
  type UiVersion,
} from "./resolveUiVersion";

/** The UI version the current tenant shows on a surface. */
export function useUiVersion(surface: UiSurface): UiVersion {
  const { newUi } = useTenantSchema();
  return resolveUiVersion(newUi, surface);
}

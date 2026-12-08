"use client";

import {
  adminFieldRoots,
  buildAdminContentPatch,
  resolveAdminFields,
  type AdminField,
} from "@/lib/tenant/adminSchemaContent";
import ExpandMore from "@mui/icons-material/ExpandMore";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Typography,
} from "@mui/material";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useTenantSchema } from "../../components/SchemaProvider";
import { SchemaValueFields } from "../../super/schemaResourceFields";

const GROUP_TITLES: Record<string, string> = {
  attestations: "Agreements",
  autoCancel: "Auto-cancel",
  calendarConfig: "Calendar",
  ccEmails: "Email copies",
  declinedGracePeriod: "Decline grace period",
  emailNotifications: "Emails",
  form: "Form",
  interimHighlightThresholdHours: "Interim highlight",
  policy: "Policy",
  tenant: "Names",
  training: "Safety training",
  resources: "Rooms",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneRecord(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

export default function BookingContentSettings() {
  const providerSchema = useTenantSchema();
  const params = useParams<{ tenant: string }>();
  const tenant = typeof params?.tenant === "string" ? params.tenant : undefined;
  const [draft, setDraft] = useState<Record<string, unknown>>(() =>
    cloneRecord(providerSchema as unknown as Record<string, unknown>),
  );
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`/api/tenantSchema/${tenant}?raw=1`);
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(body.error ?? `Could not load the schema (${response.status})`);
        }
        const body: unknown = await response.json();
        if (!cancelled && isRecord(body)) {
          setDraft(cloneRecord(body));
          setReady(true);
          setSaved(false);
          setError(null);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error ? loadError.message : "Could not load the schema",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tenant]);

  const grants: AdminField[] = resolveAdminFields(draft);
  const roots = adminFieldRoots(grants).filter((root) => root in draft);

  const handleSave = async () => {
    if (!tenant || !ready) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch(`/api/tenantSchema/${tenant}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAdminContentPatch(draft, grants)),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? `Save failed (${response.status})`);
      }
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const saveBar = (
    <Box display="flex" alignItems="center" gap={2} sx={{ my: 2 }}>
      <Button variant="contained" onClick={handleSave} disabled={saving || !ready}>
        {saving ? "Saving…" : "Save"}
      </Button>
      {error ? (
        <Typography color="error" variant="body2">
          {error}
        </Typography>
      ) : null}
      {saved ? (
        <Typography color="success.main" variant="body2">
          Saved.
        </Typography>
      ) : null}
    </Box>
  );

  return (
    <Box>
      <Typography variant="h6">Booking content</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Fields this tenant lets an admin edit. Refresh the page after saving to
        see the changes.
      </Typography>
      {saveBar}
      {roots.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No fields are editable.
        </Typography>
      ) : null}
      {roots.map((root, index) => (
        <Accordion key={root} defaultExpanded={index === 0} disableGutters>
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Typography>{GROUP_TITLES[root] ?? root}</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <SchemaValueFields
              fieldKey={root}
              value={draft[root]}
              guide={grants}
              onChange={(next) =>
                setDraft((current) => ({ ...current, [root]: next }))
              }
            />
          </AccordionDetails>
        </Accordion>
      ))}
      {saveBar}
    </Box>
  );
}

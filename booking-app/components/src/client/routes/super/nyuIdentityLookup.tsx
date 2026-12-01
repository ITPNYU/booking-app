"use client";

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  InputAdornment,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { TENANTS } from "../../../constants/tenants";
import {
  explainIdentityProgramMatch,
  identityDeptCodes,
  identityMatchesCodes,
  itpAccessCodes,
  ITP_ACCESS_PROGRAM,
  type IdentityDeptFields,
  type ProgramMatch,
} from "../../../utils/nyuIdentityMatch";

type IdentityResult = Record<string, unknown>;

/** Tenant id → its `mappings.program`, as stored in the tenant schema. */
type ProgramMappings = Record<string, Record<string, unknown>>;

const TEMPLATE_SCHEMA_ID = "_template";

/**
 * Load every tenant's program mapping so the lookup can show how the app
 * classifies this identity. Failures are reported per tenant, not thrown.
 */
async function fetchProgramMappings(): Promise<{
  mappings: ProgramMappings;
  errors: string[];
}> {
  const listRes = await fetch("/api/tenantSchema");
  if (!listRes.ok) {
    return { mappings: {}, errors: ["Could not list tenant schemas."] };
  }
  const { ids } = (await listRes.json()) as { ids?: unknown[] };
  const tenantIds = (ids ?? []).filter(
    (id): id is string => typeof id === "string" && id !== TEMPLATE_SCHEMA_ID,
  );

  const mappings: ProgramMappings = {};
  const errors: string[] = [];
  await Promise.all(
    tenantIds.map(async (tenantId) => {
      try {
        const res = await fetch(
          `/api/tenantSchema/${encodeURIComponent(tenantId)}`,
        );
        if (!res.ok) throw new Error(String(res.status));
        const schema = await res.json();
        mappings[tenantId] = schema?.mappings?.program ?? {};
      } catch {
        errors.push(`Could not load the ${tenantId} schema.`);
      }
    }),
  );
  return { mappings, errors };
}

/** Mirrors /api/nyu/entitlements: MC is open to all, ITP is gated. */
function tenantAccess(
  tenantId: string,
  identity: IdentityDeptFields,
  programMapping: Record<string, unknown>,
): string {
  if (tenantId === TENANTS.MC) return "Open to all NYU";
  if (tenantId === TENANTS.ITP) {
    const codes = itpAccessCodes(programMapping);
    if (codes.length === 0) {
      return `Not configured ("${ITP_ACCESS_PROGRAM}" has no codes)`;
    }
    return identityMatchesCodes(identity, codes) ? "Granted" : "Denied";
  }
  return "Not checked";
}

function describeMatch(match?: ProgramMatch): string {
  if (!match) return "No match (user picks a department)";
  const field =
    match.kind === "sys" ? "dept_code / SYS" : "reporting_dept_code / RPT";
  return `${match.program}\nvia ${match.code} (${field})`;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

type Row = { key: string; value: ReactNode; monospace?: boolean };

/** Heading above each result column; identical in both so they top-align. */
function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
      {children}
    </Typography>
  );
}

/** Two-column key/value table shared by the raw response and mapping result. */
function KeyValueTable({ rows }: { rows: Row[] }) {
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small">
        <TableBody>
          {rows.map(({ key, value, monospace }) => (
            <TableRow key={key} hover>
              <TableCell
                sx={{
                  fontWeight: 600,
                  width: "35%",
                  color: "text.secondary",
                  fontFamily: "monospace",
                  fontSize: "0.8rem",
                  verticalAlign: "top",
                }}
              >
                {key}
              </TableCell>
              <TableCell
                sx={{
                  fontFamily: monospace ? "monospace" : "inherit",
                  fontSize: "0.85rem",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  verticalAlign: "top",
                }}
              >
                {value}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function IdentityTable({ data }: { data: IdentityResult }) {
  return (
    <KeyValueTable
      rows={Object.entries(data).map(([key, value]) => ({
        key,
        value: formatValue(value),
        monospace: typeof value === "object" && value !== null,
      }))}
    />
  );
}

function MappingResult({
  identity,
  mappings,
  errors,
}: {
  identity: IdentityDeptFields;
  mappings: ProgramMappings;
  errors: string[];
}) {
  const { sys, rpt } = identityDeptCodes(identity);
  const rows: Row[] = [
    { key: "SYS codes", value: sys.join(", ") || "—", monospace: true },
    { key: "RPT codes", value: rpt.join(", ") || "—", monospace: true },
  ];
  for (const tenantId of Object.keys(mappings).sort()) {
    rows.push(
      {
        key: `${tenantId} access`,
        value: tenantAccess(tenantId, identity, mappings[tenantId]),
      },
      {
        key: `${tenantId} department`,
        value: describeMatch(
          explainIdentityProgramMatch(mappings[tenantId], identity),
        ),
      },
    );
  }

  return (
    <>
      <KeyValueTable rows={rows} />
      {errors.map((message) => (
        <Alert key={message} severity="warning" sx={{ mt: 2 }}>
          {message}
        </Alert>
      ))}
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mt: 1 }}
      >
        Codes come from every identity record the person has, matched against
        each tenant schema&apos;s mappings.program.
      </Typography>
    </>
  );
}

export default function NyuIdentityLookup() {
  const [netId, setNetId] = useState("");
  const [loading, setLoading] = useState(false);
  const lookupInFlightRef = useRef(false);
  const [result, setResult] = useState<IdentityResult | null>(null);
  const [mappings, setMappings] = useState<{
    mappings: ProgramMappings;
    errors: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queriedNetId, setQueriedNetId] = useState<string | null>(null);

  const handleLookup = async () => {
    const trimmed = netId.trim();
    if (!trimmed || lookupInFlightRef.current) return;

    lookupInFlightRef.current = true;
    setLoading(true);
    setError(null);
    setResult(null);
    setMappings(null);
    setQueriedNetId(trimmed);

    // Re-read the schemas on every lookup so schema edits show up immediately.
    const mappingsPromise = fetchProgramMappings().catch(() => ({
      mappings: {},
      errors: ["Could not load tenant schemas."],
    }));

    try {
      const response = await fetch(
        `/api/nyu/identity/${encodeURIComponent(trimmed)}`,
      );
      const data = await response.json();
      setMappings(await mappingsPromise);

      if (!response.ok) {
        setError(
          data?.error ?? `Request failed with status ${response.status}`,
        );
      } else if (!data) {
        setError("No identity record found for this NetID.");
      } else {
        setResult(data);
      }
    } catch {
      setError("Network error — could not reach the identity API.");
    } finally {
      lookupInFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleLookup();
  };

  return (
    <Box sx={{ maxWidth: 1400, mt: 4 }}>
      <Typography variant="h6" gutterBottom>
        NYU Identity Lookup
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Enter a NetID to retrieve the identity record from the NYU Identity API
        and see how the app maps it to tenant access and a department.
      </Typography>
      <Divider sx={{ mb: 3 }} />

      <Box sx={{ display: "flex", gap: 2, alignItems: "flex-start" }}>
        <TextField
          label="NetID"
          value={netId}
          onChange={(e) => setNetId(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          size="small"
          sx={{ width: 260 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
          placeholder="e.g. abc123"
          autoComplete="off"
        />
        <Button
          variant="contained"
          onClick={handleLookup}
          disabled={loading || !netId.trim()}
          startIcon={
            loading ? <CircularProgress size={16} color="inherit" /> : undefined
          }
        >
          {loading ? "Looking up…" : "Look Up"}
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mt: 3 }}>
          {error}
        </Alert>
      )}

      {result && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Results for{" "}
            <Box
              component="span"
              sx={{ fontFamily: "monospace", fontWeight: 600 }}
            >
              {queriedNetId}
            </Box>
          </Typography>
          <Box
            sx={{
              mt: 3,
              display: "grid",
              gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
              gap: 3,
              alignItems: "start",
            }}
          >
            <Box>
              <SectionHeading>Raw API response</SectionHeading>
              <IdentityTable data={result} />
            </Box>
            <Box>
              <SectionHeading>Mapping result</SectionHeading>
              {mappings ? (
                <MappingResult
                  identity={result as IdentityDeptFields}
                  mappings={mappings.mappings}
                  errors={mappings.errors}
                />
              ) : (
                <CircularProgress size={20} />
              )}
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
}

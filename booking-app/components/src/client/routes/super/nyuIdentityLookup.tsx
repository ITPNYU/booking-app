"use client";

import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  InputAdornment,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { useRef, useState, type KeyboardEvent } from "react";
import { TENANTS } from "../../../constants/tenants";
import {
  explainIdentityProgramMatch,
  identityDeptCodes,
  identityMatchesProgramMapping,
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
): { label: string; color: "success" | "error" | "default" } {
  if (tenantId === TENANTS.MC)
    return { label: "Open to all", color: "success" };
  if (tenantId === TENANTS.ITP) {
    return identityMatchesProgramMapping(identity, programMapping)
      ? { label: "Granted", color: "success" }
      : { label: "Denied", color: "error" };
  }
  return { label: "Not checked", color: "default" };
}

function CodeChips({ codes }: { codes: string[] }) {
  if (codes.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        —
      </Typography>
    );
  }
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
      {codes.map((code) => (
        <Chip
          key={code}
          label={code}
          size="small"
          variant="outlined"
          sx={{ fontFamily: "monospace" }}
        />
      ))}
    </Box>
  );
}

function MatchCell({ match }: { match?: ProgramMatch }) {
  if (!match) {
    return (
      <Typography variant="body2" color="text.secondary">
        No match — user picks a department
      </Typography>
    );
  }
  return (
    <Box>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {match.program}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        via{" "}
        <Box component="span" sx={{ fontFamily: "monospace" }}>
          {match.code}
        </Box>{" "}
        (
        {match.kind === "sys" ? "dept_code / SYS" : "reporting_dept_code / RPT"}
        )
      </Typography>
    </Box>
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
  const tenantIds = Object.keys(mappings).sort();

  return (
    <Paper variant="outlined" sx={{ mt: 3, p: 2 }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
        Mapping result
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        How the app classifies this identity, using each tenant schema&apos;s{" "}
        <Box component="span" sx={{ fontFamily: "monospace" }}>
          mappings.program
        </Box>{" "}
        codes. Codes come from every identity record the person has.
      </Typography>

      <Box sx={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 1 }}>
        <Typography variant="body2" color="text.secondary">
          SYS codes
        </Typography>
        <CodeChips codes={sys} />
        <Typography variant="body2" color="text.secondary">
          RPT codes
        </Typography>
        <CodeChips codes={rpt} />
      </Box>

      {errors.map((message) => (
        <Alert key={message} severity="warning" sx={{ mt: 2 }}>
          {message}
        </Alert>
      ))}

      {tenantIds.length > 0 && (
        <TableContainer sx={{ mt: 2 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Tenant</TableCell>
                <TableCell>Tenant access</TableCell>
                <TableCell>Department pre-fill</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {tenantIds.map((tenantId) => {
                const access = tenantAccess(
                  tenantId,
                  identity,
                  mappings[tenantId],
                );
                return (
                  <TableRow key={tenantId}>
                    <TableCell sx={{ fontFamily: "monospace" }}>
                      {tenantId}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={access.label}
                        color={access.color}
                        size="small"
                      />
                    </TableCell>
                    <TableCell>
                      <MatchCell
                        match={explainIdentityProgramMatch(
                          mappings[tenantId],
                          identity,
                        )}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Paper>
  );
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

function IdentityTable({ data }: { data: IdentityResult }) {
  const entries = Object.entries(data);
  return (
    <TableContainer component={Paper} variant="outlined" sx={{ mt: 3 }}>
      <Table size="small">
        <TableBody>
          {entries.map(([key, value]) => (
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
                  fontFamily:
                    typeof value === "object" ? "monospace" : "inherit",
                  fontSize: "0.85rem",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {formatValue(value)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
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
              display: "grid",
              gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
              gap: 3,
              alignItems: "start",
            }}
          >
            <Box>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 600, mt: 3, mb: -2 }}
              >
                Raw API response
              </Typography>
              <IdentityTable data={result} />
            </Box>
            {mappings && (
              <MappingResult
                identity={result as IdentityDeptFields}
                mappings={mappings.mappings}
                errors={mappings.errors}
              />
            )}
          </Box>
        </Box>
      )}
    </Box>
  );
}

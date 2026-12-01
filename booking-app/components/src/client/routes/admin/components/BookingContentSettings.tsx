"use client";

import {
  ADMIN_ALERT_SEVERITIES,
  ADMIN_CONTENT_SERVICE_KEYS,
  ADMIN_CONTEXT_LABEL_KEYS,
  ADMIN_EMAIL_KEYS,
} from "@/lib/tenant/adminSchemaContent";
import ExpandMore from "@mui/icons-material/ExpandMore";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import { useParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import type {
  FormAlertSeverity,
  Resource,
  ResourceFormOption,
  ResourceFormSectionConfig,
  ResourceStaffingConfig,
  SchemaContextType,
} from "../../components/schemaTypes";
import { useTenantSchema } from "../../components/SchemaProvider";

const SERVICE_TITLES: Record<
  (typeof ADMIN_CONTENT_SERVICE_KEYS)[number],
  string
> = {
  annex: "Auxiliary spaces",
  setup: "Room setup",
  staffing: "Staffing",
  furnishings: "Furniture",
  equipment: "Equipment",
  catering: "Catering",
  cleaning: "Cleaning",
  security: "Security",
  auxiliarySpace: "Auxiliary spaces",
};

const CONTEXT_LABEL_TITLES: Record<
  (typeof ADMIN_CONTEXT_LABEL_KEYS)[number],
  string
> = {
  user: "Booker",
  worker: "PA",
  reviewer: "Liaison",
  services: "Services",
  admin: "Admin",
};

const EMAIL_LABELS: Record<(typeof ADMIN_EMAIL_KEYS)[number], string> = {
  requestedUser: "Request received",
  requestedNeedsApproval: "Request needs approval",
  reviewedNeedsApproval: "Review needs another approval",
  approvedWalkIn: "Approved, walk-in",
  approvedVIP: "Approved, VIP",
  approvedUser: "Approved",
  checkedOut: "Checked out",
  checkedIn: "Checked in",
  declined: "Declined",
  canceled: "Canceled",
  canceledLate: "Canceled late",
  noShow: "No show",
  closed: "Closed",
  reassignedUser: "Reassigned, new requester",
  reassignedPreviousUser: "Reassigned, previous requester",
};

type ChartDraft = {
  label: string | null;
  descriptionHtml: string | null;
};

type OptionDraft = {
  value: string;
  label: string;
  descriptionHtml: string | null;
  chartField?: ChartDraft;
};

type StaffingSectionDraft = {
  key: string;
  label: string;
  descriptionHtml: string;
  options: OptionDraft[];
};

type ServiceDraft = {
  key: (typeof ADMIN_CONTENT_SERVICE_KEYS)[number];
  kind: "section" | "staffing";
  label: string;
  descriptionHtml: string;
  detailsLabel?: string;
  detailsDescriptionHtml?: string;
  chartField?: ChartDraft;
  options: OptionDraft[];
  sections: StaffingSectionDraft[];
};

type RoomDraft = {
  resourceId: string;
  name: string;
  infoUrl: string | null;
  services: ServiceDraft[];
};

type AlertDraft = {
  id: string;
  slot: string;
  message: string;
  severity: FormAlertSeverity;
};

type ContentDraft = {
  name: string;
  logo: string;
  nameForPolicy: string;
  contextLabels: Record<(typeof ADMIN_CONTEXT_LABEL_KEYS)[number], string>;
  resourceName: string;
  policy: string;
  attestations: { id: string; html: string }[];
  alerts: AlertDraft[];
  productionSchedule: {
    label: string;
    description: string;
    templateLink: string;
    templateLinkText: string;
    calendarBannerMessage: string;
  };
  warning: { message: string; policyLink: string };
  emails: Record<(typeof ADMIN_EMAIL_KEYS)[number], string>;
  resources: RoomDraft[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function asSeverity(value: unknown): FormAlertSeverity {
  return typeof value === "string" &&
    (ADMIN_ALERT_SEVERITIES as readonly string[]).includes(value)
    ? (value as FormAlertSeverity)
    : "info";
}

function chartDraft(
  chart: ResourceFormOption["chartField"],
): ChartDraft | undefined {
  if (!chart || !isRecord(chart)) return undefined;
  return {
    label: typeof chart.label === "string" ? chart.label : null,
    descriptionHtml:
      typeof chart.descriptionHtml === "string" ? chart.descriptionHtml : null,
  };
}

function optionDraft(option: ResourceFormOption): OptionDraft | null {
  if (typeof option.value !== "string" || !option.value) return null;
  const chart = chartDraft(option.chartField);
  return {
    value: option.value,
    label: typeof option.label === "string" ? option.label : "",
    descriptionHtml:
      typeof option.descriptionHtml === "string" ? option.descriptionHtml : null,
    ...(chart ? { chartField: chart } : {}),
  };
}

function optionDrafts(options: ResourceFormOption[] | undefined): OptionDraft[] {
  if (!Array.isArray(options)) return [];
  return options.flatMap((option) => {
    const draft = optionDraft(option);
    return draft ? [draft] : [];
  });
}

function sectionDraft(
  key: ServiceDraft["key"],
  section: ResourceFormSectionConfig,
): ServiceDraft {
  const chart = chartDraft(section.chartField);
  return {
    key,
    kind: "section",
    label: section.label ?? "",
    descriptionHtml: section.descriptionHtml ?? "",
    ...("detailsLabel" in section && typeof section.detailsLabel === "string"
      ? { detailsLabel: section.detailsLabel }
      : {}),
    ...("detailsDescriptionHtml" in section &&
    typeof section.detailsDescriptionHtml === "string"
      ? { detailsDescriptionHtml: section.detailsDescriptionHtml }
      : {}),
    ...(chart ? { chartField: chart } : {}),
    options: optionDrafts(section.options),
    sections: [],
  };
}

function staffingDraft(
  key: ServiceDraft["key"],
  staffing: ResourceStaffingConfig,
): ServiceDraft {
  const sections = isRecord(staffing.sections) ? staffing.sections : {};
  return {
    key,
    kind: "staffing",
    label: staffing.label ?? "",
    descriptionHtml: staffing.descriptionHtml ?? "",
    options: [],
    sections: Object.entries(sections).flatMap(([sectionKey, section]) => {
      if (!isRecord(section)) return [];
      return [
        {
          key: sectionKey,
          label: typeof section.label === "string" ? section.label : "",
          descriptionHtml:
            typeof section.descriptionHtml === "string"
              ? section.descriptionHtml
              : "",
          options: optionDrafts(
            Array.isArray(section.options)
              ? (section.options as ResourceFormOption[])
              : [],
          ),
        },
      ];
    }),
  };
}

function roomDraft(resource: Resource): RoomDraft | null {
  if (!resource.resourceId) return null;
  const services = isRecord(resource.services) ? resource.services : null;
  const serviceDrafts: ServiceDraft[] = [];
  if (services) {
    for (const key of ADMIN_CONTENT_SERVICE_KEYS) {
      const section = services[key];
      if (!isRecord(section)) continue;
      serviceDrafts.push(
        key === "staffing"
          ? staffingDraft(key, section as ResourceStaffingConfig)
          : sectionDraft(key, section as ResourceFormSectionConfig),
      );
    }
  }
  const training = resource.training;
  return {
    resourceId: resource.resourceId,
    name: resource.name ?? "",
    infoUrl:
      training && typeof training === "object" ? (training.infoUrl ?? "") : null,
    services: serviceDrafts,
  };
}

function draftFromSchema(schema: SchemaContextType): ContentDraft {
  const labels = schema.tenant?.contextLabels;
  const schedule = schema.form?.productionSchedule;
  const warning = schema.calendarConfig?.timeSensitiveRequestWarning;
  const emails = schema.emailNotifications;
  return {
    name: schema.tenant?.name ?? "",
    logo: schema.tenant?.logo ?? "",
    nameForPolicy: schema.tenant?.nameForPolicy ?? "",
    contextLabels: {
      user: labels?.user ?? "",
      worker: labels?.worker ?? "",
      reviewer: labels?.reviewer ?? "",
      services: labels?.services ?? "",
      admin: labels?.admin ?? "",
    },
    resourceName: schema.resourceName ?? "",
    policy: schema.policy ?? "",
    attestations: (schema.attestations ?? [])
      .filter((item) => item.id)
      .map((item) => ({ id: item.id, html: item.html ?? "" })),
    alerts: (schema.form?.alerts ?? []).flatMap((alert) =>
      alert.id
        ? [
            {
              id: alert.id,
              slot: alert.slot ?? "",
              message: alert.message ?? "",
              severity: asSeverity(alert.severity),
            },
          ]
        : [],
    ),
    productionSchedule: {
      label: schedule?.label ?? "",
      description: schedule?.description ?? "",
      templateLink: schedule?.templateLink ?? "",
      templateLinkText: schedule?.templateLinkText ?? "",
      calendarBannerMessage: schedule?.calendarBannerMessage ?? "",
    },
    warning: {
      message: warning?.message ?? "",
      policyLink: warning?.policyLink ?? "",
    },
    emails: {
      requestedUser: emails?.requestedUser ?? "",
      requestedNeedsApproval: emails?.requestedNeedsApproval ?? "",
      reviewedNeedsApproval: emails?.reviewedNeedsApproval ?? "",
      approvedWalkIn: emails?.approvedWalkIn ?? "",
      approvedVIP: emails?.approvedVIP ?? "",
      checkedOut: emails?.checkedOut ?? "",
      checkedIn: emails?.checkedIn ?? "",
      declined: emails?.declined ?? "",
      canceled: emails?.canceled ?? "",
      canceledLate: emails?.canceledLate ?? "",
      noShow: emails?.noShow ?? "",
      closed: emails?.closed ?? "",
      approvedUser: emails?.approvedUser ?? "",
      reassignedUser: emails?.reassignedUser ?? "",
      reassignedPreviousUser: emails?.reassignedPreviousUser ?? "",
    },
    resources: (schema.resources ?? []).flatMap((resource) => {
      const draft = roomDraft(resource);
      return draft ? [draft] : [];
    }),
  };
}

function chartPatch(chart: ChartDraft | undefined): Record<string, string> | undefined {
  if (!chart) return undefined;
  const patch: Record<string, string> = {};
  if (chart.label !== null) patch.label = chart.label;
  if (chart.descriptionHtml !== null) patch.descriptionHtml = chart.descriptionHtml;
  return Object.keys(patch).length > 0 ? patch : undefined;
}

function optionPatch(option: OptionDraft): Record<string, unknown> {
  const chart = chartPatch(option.chartField);
  return {
    value: option.value,
    label: option.label,
    ...(option.descriptionHtml !== null
      ? { descriptionHtml: option.descriptionHtml }
      : {}),
    ...(chart ? { chartField: chart } : {}),
  };
}

function servicePatch(service: ServiceDraft): Record<string, unknown> {
  if (service.kind === "staffing") {
    const sections: Record<string, unknown> = {};
    for (const section of service.sections) {
      sections[section.key] = {
        label: section.label,
        descriptionHtml: section.descriptionHtml,
        ...(section.options.length > 0
          ? { options: section.options.map(optionPatch) }
          : {}),
      };
    }
    return {
      label: service.label,
      descriptionHtml: service.descriptionHtml,
      ...(service.sections.length > 0 ? { sections } : {}),
    };
  }
  const chart = chartPatch(service.chartField);
  return {
    label: service.label,
    descriptionHtml: service.descriptionHtml,
    ...(service.detailsLabel !== undefined
      ? { detailsLabel: service.detailsLabel }
      : {}),
    ...(service.detailsDescriptionHtml !== undefined
      ? { detailsDescriptionHtml: service.detailsDescriptionHtml }
      : {}),
    ...(chart ? { chartField: chart } : {}),
    ...(service.options.length > 0
      ? { options: service.options.map(optionPatch) }
      : {}),
  };
}

function patchFromDraft(draft: ContentDraft): Record<string, unknown> {
  return {
    tenant: {
      name: draft.name,
      logo: draft.logo,
      nameForPolicy: draft.nameForPolicy,
      contextLabels: draft.contextLabels,
    },
    resourceName: draft.resourceName,
    policy: draft.policy,
    ...(draft.attestations.length > 0
      ? {
          attestations: draft.attestations.map((item) => ({
            id: item.id,
            html: item.html,
          })),
        }
      : {}),
    form: {
      ...(draft.alerts.length > 0
        ? {
            alerts: draft.alerts.map((alert) => ({
              id: alert.id,
              message: alert.message,
              severity: alert.severity,
            })),
          }
        : {}),
      productionSchedule: draft.productionSchedule,
    },
    calendarConfig: {
      timeSensitiveRequestWarning: draft.warning,
    },
    emailNotifications: draft.emails,
    ...(draft.resources.length > 0
      ? {
          resources: draft.resources.map((room) => ({
            resourceId: room.resourceId,
            name: room.name,
            ...(room.infoUrl !== null ? { training: { infoUrl: room.infoUrl } } : {}),
            ...(room.services.length > 0
              ? {
                  services: Object.fromEntries(
                    room.services.map((service) => [
                      service.key,
                      servicePatch(service),
                    ]),
                  ),
                }
              : {}),
          })),
        }
      : {}),
  };
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
  helperText,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  helperText?: string;
  disabled?: boolean;
}) {
  return (
    <TextField
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      multiline={multiline}
      minRows={multiline ? 3 : undefined}
      helperText={helperText}
      disabled={disabled}
      fullWidth
      size="small"
      sx={{ mt: 2 }}
    />
  );
}

function SaveBar({
  saving,
  error,
  saved,
  onSave,
}: {
  saving: boolean;
  error: string | null;
  saved: boolean;
  onSave: () => void;
}) {
  return (
    <Box sx={{ mt: 2, display: "flex", alignItems: "center", gap: 2 }}>
      <Button variant="contained" onClick={onSave} disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </Button>
      {error && (
        <Typography variant="body2" color="error">
          {error}
        </Typography>
      )}
      {!error && saved && (
        <Typography variant="body2" color="success.main">
          Saved.
        </Typography>
      )}
    </Box>
  );
}

function sectionShell(title: string, children: ReactNode, expanded = false) {
  return (
    <Accordion
      defaultExpanded={expanded}
      disableGutters
      elevation={0}
      sx={{
        border: "1px solid #21212114",
        "&:before": { display: "none" },
        mb: 1,
      }}
    >
      <AccordionSummary expandIcon={<ExpandMore />}>
        <Typography>{title}</Typography>
      </AccordionSummary>
      <AccordionDetails>{children}</AccordionDetails>
    </Accordion>
  );
}

function OptionFields({
  option,
  disabled,
  onChange,
}: {
  option: OptionDraft;
  disabled: boolean;
  onChange: (option: OptionDraft) => void;
}) {
  return (
    <Box sx={{ pl: 2, mt: 1 }}>
      <Typography variant="body2" color="text.secondary">
        Option {option.value}
      </Typography>
      <Field
        label="Label"
        value={option.label}
        disabled={disabled}
        onChange={(label) => onChange({ ...option, label })}
      />
      <Field
        label="Description HTML"
        value={option.descriptionHtml ?? ""}
        multiline
        disabled={disabled}
        onChange={(descriptionHtml) => onChange({ ...option, descriptionHtml })}
      />
      {option.chartField && (
        <>
          <Field
            label="Chart field label"
            value={option.chartField.label ?? ""}
            disabled={disabled}
            onChange={(label) =>
              onChange({
                ...option,
                chartField: { ...option.chartField!, label },
              })
            }
          />
          <Field
            label="Chart field description HTML"
            value={option.chartField.descriptionHtml ?? ""}
            multiline
            disabled={disabled}
            onChange={(descriptionHtml) =>
              onChange({
                ...option,
                chartField: { ...option.chartField!, descriptionHtml },
              })
            }
          />
        </>
      )}
    </Box>
  );
}

function ServiceFields({
  service,
  disabled,
  onChange,
}: {
  service: ServiceDraft;
  disabled: boolean;
  onChange: (service: ServiceDraft) => void;
}) {
  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle2">
        {SERVICE_TITLES[service.key] ?? service.key}
      </Typography>
      <Field
        label="Label"
        value={service.label}
        disabled={disabled}
        onChange={(label) => onChange({ ...service, label })}
      />
      <Field
        label="Description HTML"
        value={service.descriptionHtml}
        multiline
        disabled={disabled}
        onChange={(descriptionHtml) => onChange({ ...service, descriptionHtml })}
      />
      {service.detailsLabel !== undefined && (
        <Field
          label="Details label"
          value={service.detailsLabel}
          disabled={disabled}
          onChange={(detailsLabel) => onChange({ ...service, detailsLabel })}
        />
      )}
      {service.detailsDescriptionHtml !== undefined && (
        <Field
          label="Details description HTML"
          value={service.detailsDescriptionHtml}
          multiline
          disabled={disabled}
          onChange={(detailsDescriptionHtml) =>
            onChange({ ...service, detailsDescriptionHtml })
          }
        />
      )}
      {service.chartField && (
        <>
          <Field
            label="Chart field label"
            value={service.chartField.label ?? ""}
            disabled={disabled}
            onChange={(label) =>
              onChange({
                ...service,
                chartField: { ...service.chartField!, label },
              })
            }
          />
          <Field
            label="Chart field description HTML"
            value={service.chartField.descriptionHtml ?? ""}
            multiline
            disabled={disabled}
            onChange={(descriptionHtml) =>
              onChange({
                ...service,
                chartField: { ...service.chartField!, descriptionHtml },
              })
            }
          />
        </>
      )}
      {service.options.map((option, index) => (
        <OptionFields
          key={option.value}
          option={option}
          disabled={disabled}
          onChange={(next) =>
            onChange({
              ...service,
              options: service.options.map((item, itemIndex) =>
                itemIndex === index ? next : item,
              ),
            })
          }
        />
      ))}
      {service.sections.map((section) => (
        <Box key={section.key} sx={{ pl: 2, mt: 2 }}>
          <Typography variant="body2">{section.label || section.key}</Typography>
          <Field
            label="Label"
            value={section.label}
            disabled={disabled}
            onChange={(label) =>
              onChange({
                ...service,
                sections: service.sections.map((item) =>
                  item.key === section.key ? { ...item, label } : item,
                ),
              })
            }
          />
          <Field
            label="Description HTML"
            value={section.descriptionHtml}
            multiline
            disabled={disabled}
            onChange={(descriptionHtml) =>
              onChange({
                ...service,
                sections: service.sections.map((item) =>
                  item.key === section.key ? { ...item, descriptionHtml } : item,
                ),
              })
            }
          />
          {section.options.map((option, index) => (
            <OptionFields
              key={option.value}
              option={option}
              disabled={disabled}
              onChange={(next) =>
                onChange({
                  ...service,
                  sections: service.sections.map((item) =>
                    item.key === section.key
                      ? {
                          ...item,
                          options: item.options.map((current, optionIndex) =>
                            optionIndex === index ? next : current,
                          ),
                        }
                      : item,
                  ),
                })
              }
            />
          ))}
        </Box>
      ))}
    </Box>
  );
}

export default function BookingContentSettings() {
  const schema = useTenantSchema();
  const params = useParams<{ tenant: string }>();
  const tenant = typeof params?.tenant === "string" ? params.tenant : undefined;
  const [draft, setDraft] = useState(() => draftFromSchema(schema));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDraft(draftFromSchema(schema));
    setSaved(false);
    setError(null);
  }, [schema]);

  const handleSave = async () => {
    if (!tenant) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch(`/api/tenantSchema/${tenant}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchFromDraft(draft)),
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
    <SaveBar saving={saving} error={error} saved={saved} onSave={handleSave} />
  );

  return (
    <Box>
      <Typography variant="h6">Booking content</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Labels, policy text, agreements, messages, and emails for this tenant.
        Room rules, calendars, and the approval flow stay in the super admin
        schema editor. Refresh the page after saving to see the changes.
      </Typography>
      {saveBar}

      {sectionShell(
        "Names",
        <>
          <Field
            label="Tenant name"
            value={draft.name}
            disabled={saving}
            onChange={(name) => setDraft({ ...draft, name })}
          />
          <Field
            label="Logo path"
            value={draft.logo}
            disabled={saving}
            onChange={(logo) => setDraft({ ...draft, logo })}
          />
          <Field
            label="Name on the policy page"
            value={draft.nameForPolicy}
            disabled={saving}
            onChange={(nameForPolicy) => setDraft({ ...draft, nameForPolicy })}
          />
          <Field
            label="Bookings table column"
            value={draft.resourceName}
            disabled={saving}
            helperText="Header for the bookable thing, such as Room."
            onChange={(resourceName) => setDraft({ ...draft, resourceName })}
          />
          {ADMIN_CONTEXT_LABEL_KEYS.map((key) => (
            <Field
              key={key}
              label={`${CONTEXT_LABEL_TITLES[key]} label`}
              value={draft.contextLabels[key]}
              disabled={saving}
              helperText="Name shown for this role in the navigation."
              onChange={(value) =>
                setDraft({
                  ...draft,
                  contextLabels: { ...draft.contextLabels, [key]: value },
                })
              }
            />
          ))}
        </>,
        true,
      )}

      {sectionShell(
        "Policy",
        <Field
          label="Policy HTML"
          value={draft.policy}
          multiline
          disabled={saving}
          onChange={(policy) => setDraft({ ...draft, policy })}
        />,
      )}

      {draft.attestations.length > 0 &&
        sectionShell(
          "Agreements",
          draft.attestations.map((item, index) => (
            <Field
              key={item.id}
              label={item.id}
              value={item.html}
              multiline
              disabled={saving}
              onChange={(html) =>
                setDraft({
                  ...draft,
                  attestations: draft.attestations.map((current, currentIndex) =>
                    currentIndex === index ? { ...current, html } : current,
                  ),
                })
              }
            />
          )),
        )}

      {sectionShell(
        "Messages",
        <>
          {draft.alerts.map((alert, index) => (
            <Box key={alert.id} sx={{ mt: index === 0 ? 0 : 2 }}>
              <Typography variant="body2" color="text.secondary">
                {alert.id}
                {alert.slot ? ` · ${alert.slot}` : ""}
              </Typography>
              <Field
                label="Message"
                value={alert.message}
                multiline
                disabled={saving}
                onChange={(message) =>
                  setDraft({
                    ...draft,
                    alerts: draft.alerts.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, message } : current,
                    ),
                  })
                }
              />
              <TextField
                select
                label="Severity"
                value={alert.severity}
                disabled={saving}
                fullWidth
                size="small"
                sx={{ mt: 2 }}
                onChange={(event) => {
                  const severity = asSeverity(event.target.value);
                  setDraft({
                    ...draft,
                    alerts: draft.alerts.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, severity } : current,
                    ),
                  });
                }}
              >
                {ADMIN_ALERT_SEVERITIES.map((severity) => (
                  <MenuItem key={severity} value={severity}>
                    {severity}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          ))}
          <Typography variant="subtitle2" sx={{ mt: 3 }}>
            Production schedule
          </Typography>
          <Field
            label="Field label"
            value={draft.productionSchedule.label}
            disabled={saving}
            onChange={(label) =>
              setDraft({
                ...draft,
                productionSchedule: { ...draft.productionSchedule, label },
              })
            }
          />
          <Field
            label="Instructions"
            value={draft.productionSchedule.description}
            multiline
            disabled={saving}
            onChange={(description) =>
              setDraft({
                ...draft,
                productionSchedule: { ...draft.productionSchedule, description },
              })
            }
          />
          <Field
            label="Template link"
            value={draft.productionSchedule.templateLink}
            disabled={saving}
            onChange={(templateLink) =>
              setDraft({
                ...draft,
                productionSchedule: { ...draft.productionSchedule, templateLink },
              })
            }
          />
          <Field
            label="Template link text"
            value={draft.productionSchedule.templateLinkText}
            disabled={saving}
            onChange={(templateLinkText) =>
              setDraft({
                ...draft,
                productionSchedule: {
                  ...draft.productionSchedule,
                  templateLinkText,
                },
              })
            }
          />
          <Field
            label="Calendar banner"
            value={draft.productionSchedule.calendarBannerMessage}
            multiline
            disabled={saving}
            onChange={(calendarBannerMessage) =>
              setDraft({
                ...draft,
                productionSchedule: {
                  ...draft.productionSchedule,
                  calendarBannerMessage,
                },
              })
            }
          />
          <Typography variant="subtitle2" sx={{ mt: 3 }}>
            Short-notice warning
          </Typography>
          <Field
            label="Message"
            value={draft.warning.message}
            multiline
            disabled={saving}
            onChange={(message) =>
              setDraft({ ...draft, warning: { ...draft.warning, message } })
            }
          />
          <Field
            label="Policy link"
            value={draft.warning.policyLink}
            disabled={saving}
            onChange={(policyLink) =>
              setDraft({ ...draft, warning: { ...draft.warning, policyLink } })
            }
          />
        </>,
      )}

      {sectionShell(
        "Emails",
        ADMIN_EMAIL_KEYS.map((key) => (
          <Field
            key={key}
            label={EMAIL_LABELS[key]}
            value={draft.emails[key]}
            multiline
            disabled={saving}
            helperText={
              key === "reassignedPreviousUser"
                ? "Use ${newRequester} for the new person's name and email."
                : undefined
            }
            onChange={(value) =>
              setDraft({
                ...draft,
                emails: { ...draft.emails, [key]: value },
              })
            }
          />
        )),
      )}

      {draft.resources.length > 0 &&
        sectionShell(
          "Rooms",
          draft.resources.map((room, index) => (
            <Box key={`${room.resourceId}-${index}`} sx={{ mb: 3 }}>
              <Typography variant="subtitle1">
                {room.name || room.resourceId}
              </Typography>
              <Field
                label="Name"
                value={room.name}
                disabled={saving}
                onChange={(name) =>
                  setDraft({
                    ...draft,
                    resources: draft.resources.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, name } : current,
                    ),
                  })
                }
              />
              {room.infoUrl !== null && (
                <Field
                  label="Safety training info link"
                  value={room.infoUrl}
                  disabled={saving}
                  onChange={(infoUrl) =>
                    setDraft({
                      ...draft,
                      resources: draft.resources.map((current, currentIndex) =>
                        currentIndex === index ? { ...current, infoUrl } : current,
                      ),
                    })
                  }
                />
              )}
              {room.services.map((service) => (
                <ServiceFields
                  key={service.key}
                  service={service}
                  disabled={saving}
                  onChange={(next) =>
                    setDraft({
                      ...draft,
                      resources: draft.resources.map((current, currentIndex) =>
                        currentIndex === index
                          ? {
                              ...current,
                              services: current.services.map((item) =>
                                item.key === service.key ? next : item,
                              ),
                            }
                          : current,
                      ),
                    })
                  }
                />
              ))}
            </Box>
          )),
        )}

      {saveBar}
    </Box>
  );
}

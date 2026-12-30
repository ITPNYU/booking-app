/**
 * Initial `adminFields` list. A tenant document stores its own copy; this is
 * what new schemas and documents that have never saved the list start from.
 * A stored path allows that value and everything under it. `description` is
 * helper text for a text field.
 */
export type AdminField = {
  path: string;
  description?: string;
};

const EMAILS: AdminField[] = [
  {
    path: "emailNotifications.requestedUser",
    description: "Email to the requester when the request is received.",
  },
  {
    path: "emailNotifications.requestedNeedsApproval",
    description: "Email when a request is received and still needs approval.",
  },
  {
    path: "emailNotifications.reviewedNeedsApproval",
    description: "Email when a review is done and another approval is still required.",
  },
  {
    path: "emailNotifications.approvedWalkIn",
    description: "Email when a walk-in request is approved.",
  },
  {
    path: "emailNotifications.approvedVIP",
    description: "Email when a VIP request is approved.",
  },
  {
    path: "emailNotifications.approvedUser",
    description: "Email when a request is approved.",
  },
  {
    path: "emailNotifications.checkedOut",
    description: "Email when the booking is checked out.",
  },
  {
    path: "emailNotifications.checkedIn",
    description: "Email when the booking is checked in.",
  },
  {
    path: "emailNotifications.declined",
    description: "Email to the requester when a booking is declined.",
  },
  {
    path: "emailNotifications.canceled",
    description: "Email when a booking is canceled.",
  },
  {
    path: "emailNotifications.canceledLate",
    description: "Email when a booking is canceled late.",
  },
  {
    path: "emailNotifications.noShow",
    description: "Email when the requester does not show up.",
  },
  {
    path: "emailNotifications.closed",
    description: "Email when the booking is closed.",
  },
  {
    path: "emailNotifications.reassignedUser",
    description: "Opening of the email to the new requester after a reassignment.",
  },
  {
    path: "emailNotifications.reassignedPreviousUser",
    description:
      "Email to the previous requester after a reassignment. ${newRequester} is the new person's name and email.",
  },
];

const CC = ["approved", "canceled", "declined"] as const;

function ccFields(): AdminField[] {
  return CC.flatMap((kind) => [
    {
      path: `ccEmails.${kind}.staging`,
      description: `Staging copy of the ${kind} email. Several addresses can be separated by commas.`,
    },
    {
      path: `ccEmails.${kind}.production`,
      description: `Production copy of the ${kind} email. Several addresses can be separated by commas.`,
    },
  ]);
}

export function defaultAdminFields(): AdminField[] {
  const fields: AdminField[] = [
    {
      path: "attestations.html",
      description: "Agreement text shown before the request is submitted. HTML.",
    },
    {
      path: "autoCancel",
      description: "Cancel requests that are still unapproved shortly before they start.",
    },
    { path: "calendarConfig" },
    {
      path: "calendarConfig.startHour",
      description: "Earliest time that can be booked, for each role.",
    },
    {
      path: "calendarConfig.timeSensitiveRequestWarning.message",
      description: "Short-notice warning shown on the booking form.",
    },
    {
      path: "calendarConfig.timeSensitiveRequestWarning.policyLink",
      description: "Link to the policy from the short-notice warning.",
    },
    ...ccFields(),
    {
      path: "declinedGracePeriod",
      description: "Hours named in the decline email.",
    },
    ...EMAILS,
    {
      path: "form.alerts.message",
      description: "Banner text shown on the booking form.",
    },
    { path: "form.alerts.severity" },
    { path: "form.alerts.showInOrigin" },
    { path: "form.alerts.when" },
    { path: "form.productionSchedule" },
    {
      path: "form.productionSchedule.label",
      description: "Label for the production schedule field.",
    },
    {
      path: "form.productionSchedule.description",
      description: "Instructions shown with the production schedule field.",
    },
    {
      path: "form.productionSchedule.templateLink",
      description: "Link to the production schedule template.",
    },
    {
      path: "form.productionSchedule.templateLinkText",
      description: "Text of the template link.",
    },
    {
      path: "form.productionSchedule.calendarBannerMessage",
      description:
        "Message shown on the calendar when a long request needs a production schedule.",
    },
    {
      path: "form.showBookingType",
      description: "Ask for a booking type on the details step.",
    },
    {
      path: "form.showDepartmentCollaboration",
      description: "Ask whether the booking is a collaboration between departments.",
    },
    {
      path: "form.showNNumber",
      description: "Ask for an N-number on the details step.",
    },
    {
      path: "form.showSponsor",
      description: "Ask for a sponsor on the details step.",
    },
    {
      path: "interimHighlightThresholdHours",
      description: "Hours a request can stay pending before the admin table highlights it.",
    },
    {
      path: "policy",
      description: "Public booking policy shown on the landing page. HTML.",
    },
    { path: "tenant" },
    { path: "tenant.name", description: "Name shown in the product." },
    { path: "tenant.logo", description: "Logo path." },
    {
      path: "tenant.nameForPolicy",
      description: "Name used on the policy page.",
    },
    {
      path: "tenant.contextLabels.user",
      description: "Navigation label for the booker role.",
    },
    {
      path: "tenant.contextLabels.worker",
      description: "Navigation label for the PA role.",
    },
    {
      path: "tenant.contextLabels.reviewer",
      description: "Navigation label for the liaison role.",
    },
    {
      path: "tenant.contextLabels.services",
      description: "Navigation label for the services role.",
    },
    {
      path: "tenant.contextLabels.admin",
      description: "Navigation label for the admin role.",
    },
    { path: "training" },
    {
      path: "training.formId",
      description: "Safety training form URL for this tenant.",
    },
    { path: "resources" },
  ];
  return fields.map((field) => ({ ...field }));
}

import {
  serverFormatDate,
  serverFormatDateOnly,
} from "@/components/src/client/utils/serverDate";
import { MEDIA_COMMONS_EMAIL } from "@/components/src/mediaCommonsPolicy";
import { admins } from "@/components/src/server/admin";
import { getEmailBranchTag } from "@/components/src/server/emails";
import { DEFAULT_TENANT } from "@/components/src/constants/tenants";
import { formatDepartmentCollaboration } from "@/components/src/utils/formatters";
import { ApproverType } from "@/components/src/types";
import {
  bookingServicesDisplayForEmail,
  getBookingServicesByRoom,
  hasBookingServicesDisplay,
  type BookingServicesSource,
} from "@/components/src/utils/bookingServicesDisplay";
import { mergeRoomIdsWithAnnex } from "@/components/src/utils/resourceServicesUtils";
import { getBookingLogs } from "@/lib/firebase/server/adminDb";
import { serverGetTenantResources } from "@/lib/tenant/serverGetTenantResources";
import { getGmailClient } from "@/lib/googleClient";
import { currentBookingToolOrigin } from "@/lib/tenant/bookingToolLinks";
import fs from "fs";
import path from "path";

let Handlebars;

if (typeof window === "undefined") {
  // Import Handlebars
  Handlebars = require("handlebars");
}

/** Email templates under app/templates, keyed by the public template name. */
const EMAIL_TEMPLATE_FILES: Readonly<Record<string, string>> = {
  booking_detail: "booking_detail.html",
};

interface SendHTMLEmailParams {
  templateName: string;
  contents: Record<string, unknown>;
  targetEmail: string;
  status: string;
  eventTitle: string;
  requestNumber: number;
  body: string;
  approverType?: ApproverType;
  replyTo?: string;
  tenant?: string;
  schemaName?: string;
  subjectStatusOverride?: string;
}

export const getApprovalUrl = (
  calendarEventId: string,
  approverType?: ApproverType,
  tenant?: string,
): string => {
  const resolvedTenant = tenant || DEFAULT_TENANT;
  let urlPath: string;
  switch (approverType) {
    case ApproverType.LIAISON:
      urlPath = `/${resolvedTenant}/liaison`;
      break;
    // Final approvers include per-resource approvers who are not admins and
    // cannot open /admin. The approve page sends admins on to /admin.
    case ApproverType.FINAL_APPROVER:
      urlPath = `/${resolvedTenant}/approve`;
      break;
    default:
      urlPath = "/";
  }

  return `${currentBookingToolOrigin()}${urlPath}?calendarEventId=${calendarEventId}`;
};

export const sendHTMLEmail = async (params: SendHTMLEmailParams) => {
  const {
    templateName,
    contents,
    targetEmail,
    status,
    eventTitle,
    requestNumber,
    body,
    approverType,
    replyTo = MEDIA_COMMONS_EMAIL,
    tenant,
    schemaName = "Media Commons",
    subjectStatusOverride,
  } = params;

  // `templateName` arrives from the request body of /api/sendEmail, so it
  // must never reach the filesystem directly. Resolve it through a fixed
  // table of known template files before doing any other work.
  const templateFile = EMAIL_TEMPLATE_FILES[templateName];
  if (!templateFile) {
    throw new Error(`Unknown email template: ${String(templateName)}`);
  }

  // Check if we're in development and if the target email is an admin
  const isDevelopment = process.env.NEXT_PUBLIC_BRANCH_NAME === "development";
  let finalTargetEmail = targetEmail;

  if (isDevelopment) {
    const adminUsers = await admins();
    const adminEmails = new Set(adminUsers.map(user => user.email));
    console.log("targetEmail", targetEmail);

    // Only redirect if the email ends with @nyu.edu and is not in admin list
    if (targetEmail.endsWith("@nyu.edu") && !adminEmails.has(targetEmail)) {
      finalTargetEmail = "booking-app-devs+requester@itp.nyu.edu";
    }
  }
  console.log("finalTargetEmail", finalTargetEmail);

  const subjectStatus = subjectStatusOverride || status;
  const subj = `${getEmailBranchTag()}${subjectStatus} - ${schemaName} Request #${requestNumber}: "${eventTitle}"`;

  // Get booking logs
  const bookingLogs = await getBookingLogs(requestNumber, tenant);

  const templatePath = path.join(process.cwd(), "app/templates", templateFile);
  const templateSource = fs.readFileSync(templatePath, "utf8");

  // Register date formatting helper
  Handlebars.registerHelper("formatDate", timestamp => {
    if (!timestamp) return "";
    try {
      return serverFormatDate(timestamp);
    } catch (error) {
      console.error("Error formatting date:", error);
      return "Invalid Date";
    }
  });

  // Register equality helper
  Handlebars.registerHelper("eq", (a, b) => a === b);

  const template = Handlebars.compile(templateSource);
  const approvalUrl = approverType
    ? getApprovalUrl(
        String(contents.calendarEventId ?? ""),
        approverType,
        tenant,
      )
    : undefined;

  const annexByRoom = contents.annexByRoom;
  let tenantResources: Awaited<ReturnType<typeof serverGetTenantResources>> =
    [];
  try {
    tenantResources = await serverGetTenantResources(tenant);
  } catch (error) {
    console.error("Error fetching tenant resources for email:", error);
  }

  const fallbackRooms =
    annexByRoom && typeof annexByRoom === "object"
      ? Object.keys(annexByRoom).map(roomId => ({
          resourceId: roomId,
        }))
      : [];
  const servicesDisplay = bookingServicesDisplayForEmail(
    getBookingServicesByRoom(contents as BookingServicesSource, [
      ...tenantResources,
      ...fallbackRooms,
    ]),
    tenant ?? (contents as { tenant?: string }).tenant,
  );

  // Update contents with formatted data for the template
  const updatedContents: Record<string, unknown> = {
    ...contents,
    roomId: mergeRoomIdsWithAnnex(
      contents.roomId == null ? undefined : String(contents.roomId),
      annexByRoom as Record<string, string[]> | undefined,
    ),
    startDate: serverFormatDateOnly(String(contents.startDate ?? "")),
    endDate: serverFormatDateOnly(String(contents.endDate ?? "")),
    status,
    departmentCollaborationDisplay: formatDepartmentCollaboration(contents),
    services: {
      show: hasBookingServicesDisplay(servicesDisplay),
      bookingLevel: servicesDisplay.bookingLevel,
      rooms: servicesDisplay.rooms,
    },
  };

  const htmlBody = template({
    eventTitle,
    status,
    body,
    contents: updatedContents,
    approvalUrl,
    bookingLogs,
  });

  const messageParts = [
    "From: 'Media Commons' <>",
    `To: ${finalTargetEmail}`,
    `Reply-To: ${replyTo}`,
    "Content-Type: text/html; charset=utf-8",
    "MIME-Version: 1.0",
    `Subject: ${subj}`,
    "",
    htmlBody,
  ];
  const message = messageParts.join("\n");

  const encodedMessage = Buffer.from(message)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/={1,2}$/, "");

  const gmail = await getGmailClient();

  await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: encodedMessage,
    },
  });
};

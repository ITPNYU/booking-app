import { Timestamp } from "firebase/firestore";

export type AdminUser = {
  email: string;
  createdAt: string;
};

export type Approver = {
  email: string;
  department: string;
  createdAt: string;
  level: number;
};

export enum AttendeeAffiliation {
  NYU = "NYU Members with an active NYU ID",
  NON_NYU = "Non-NYU guests",
  BOTH = "All of the above",
}

export type Ban = {
  id?: string;
  email: string;
  bannedAt: string;
  /** Absent on a permanent ban. Timed bans block only while now is in [startsAt, endsAt). */
  startsAt?: unknown;
  endsAt?: unknown;
};

export type Booking = Inputs &
  BookingStatus & {
    calendarEventId: string;
    email: string;
    startDate: Timestamp;
    endDate: Timestamp;
    roomId: string;
    requestNumber: number;
    equipmentCheckedOut: boolean;
    equipmentServices: string;
    equipmentServicesDetails: string;
    staffingServices: string;
    staffingServicesDetails: string;
  };

// used for Booking table rows that show status
export type BookingRow = Booking & {
  status: BookingStatusLabel;
  id: string;
};

export type BookingFormDetails = Booking & {
  headerMessage?: string;
  id?: string;
  /** Per-room furnishings lines for the email template (serverBookingContents). */
  furnishingsLines?: string[];
};

export type BookingStatus = {
  calendarEventId: string;
  email: string;
  requestedAt: Timestamp;
  firstApprovedAt: Timestamp;
  firstApprovedBy: string;
  finalApprovedAt: Timestamp;
  finalApprovedBy: string;
  equipmentAt?: Timestamp;
  equipmentBy?: string;
  equipmentApprovedAt?: Timestamp;
  equipmentApprovedBy?: string;
  declinedAt: Timestamp;
  declinedBy: string;
  declineReason?: string;
  canceledAt: Timestamp;
  canceledBy: string;
  checkedInAt: Timestamp;
  checkedInBy: string;
  checkedOutAt: Timestamp;
  checkedOutBy: string;
  noShowedAt: Timestamp;
  noShowedBy: string;
  closedAt: Timestamp;
  closedBy: string;
  walkedInAt: Timestamp;
  origin: BookingOrigin;
  xstateData?: any; // XState machine data for tenants using XState
  // Media Commons service approval fields (optional)
  staffServiceApproved?: boolean;
  equipmentServiceApproved?: boolean;
  cateringServiceApproved?: boolean;
  cleaningServiceApproved?: boolean;
  securityServiceApproved?: boolean;
  setupServiceApproved?: boolean;
  furnishingsServiceApproved?: boolean;
};

// the order here is the order these are displayed as table filters
export enum BookingStatusLabel {
  APPROVED = "APPROVED",
  CANCELED = "CANCELED",
  CHECKED_IN = "CHECKED-IN",
  CHECKED_OUT = "CHECKED-OUT",
  CLOSED = "CLOSED",
  EQUIPMENT = "EQUIPMENT",
  NO_SHOW = "NO-SHOW",
  /** A history note added by staff; not a booking status (#1409). */
  NOTE = "NOTE",
  PENDING = "PENDING",
  PRE_APPROVED = "PRE-APPROVED",
  DECLINED = "DECLINED",
  MODIFIED = "MODIFIED",
  REQUESTED = "REQUESTED",
  UNKNOWN = "UNKNOWN",
  WALK_IN = "WALK-IN",
}

export type BookingType = {
  id: string;
  bookingType: string;
  createdAt: string;
};

export type CalendarEvent = {
  title: string;
  start: string;
  end: string;
  id: string;
  resourceId: string;
  calendarEventId?: string;
  display?: string;
  overlap?: boolean;
  url?: string;
};

export enum Department {
  ALT = "ALT",
  CDI = "CDI",
  GAMES = "Game Center",
  IDM = "IDM",
  ITP = "ITP / IMA / Low Res",
  MARL = "MARL",
  MPAP = "MPAP",
  MUSIC_TECH = "Music Tech",
  OTHER = "Other",
}
export type DevBranch = "development" | "staging" | "production" | "";

export enum ApproverType {
  LIAISON = "liaison",
  FINAL_APPROVER = "admin",
}

// what context are we entering the form in?
export enum FormContextLevel {
  EDIT = "/edit",
  FULL_FORM = "/book",
  MODIFICATION = "/modification",
  WALK_IN = "/walk-in",
  VIP = "/vip",
}

export type Inputs = {
  firstName: string;
  lastName: string;
  // Secondary contact fields - optional for backwards compatibility with old bookings that used secondaryName
  secondaryFirstName?: string;
  secondaryLastName?: string;
  secondaryEmail?: string;
  secondaryName?: string; // Legacy field - old bookings have this instead of split fields
  nNumber: string;
  netId: string;
  walkInNetId?: string; // NetID of the walk-in person (for safety training validation)
  phoneNumber: string;
  // School selection for auditing; optional to avoid blocking existing flows
  school?: string;
  otherSchool?: string;
  department: string;
  otherDepartment: string;
  role: string;
  sponsorFirstName: string;
  sponsorLastName: string;
  sponsorEmail: string;
  title: string;
  description: string;
  /** Free-text production schedule; required when duration exceeds schema threshold. */
  productionSchedule?: string;
  bookingType: string;
  /** "Yes" or "No": is this a collaboration between two or more departments (#1383). */
  departmentCollaboration?: string;
  /** The departments collaborating, when departmentCollaboration is "Yes". */
  collaboratingDepartments?: string[];
  /** The department name(s) typed in when "Other" is a collaborating department. */
  otherCollaboratingDepartments?: string;
  attendeeAffiliation: string;
  roomSetup: string;
  setupDetails: string;
  mediaServices: string;
  mediaServicesDetails: string;
  equipmentServices: string;
  equipmentServicesDetails: string;
  staffingServices: string;
  catering: string;
  hireSecurity: string;
  expectedAttendance: string;
  cateringService: string;
  cleaningService: string;
  missingEmail?: string;
  chartFieldForCatering: string;
  chartFieldForCleaning: string;
  chartFieldForSecurity: string;
  chartFieldForRoomSetup: string;
  roomSetupByRoom?: Record<string, string>;
  setupDetailsByRoom?: Record<string, string>;
  chartFieldForRoomSetupByRoom?: Record<string, string>;
  furnishingsByRoom?: Record<string, string>;
  chartFieldForFurnishingsByRoom?: Record<string, string>;
  furnishingsDetails?: string;
  furnishingsDetailsByRoom?: Record<string, string>;
  equipmentServicesDetailsByRoom?: Record<string, string>;
  /** Per-room catering / cleaning / security. Legacy scalars above are kept in sync as aggregates. */
  cateringByRoom?: Record<string, string>;
  chartFieldForCateringByRoom?: Record<string, string>;
  cleaningByRoom?: Record<string, string>;
  chartFieldForCleaningByRoom?: Record<string, string>;
  hireSecurityByRoom?: Record<string, string>;
  chartFieldForSecurityByRoom?: Record<string, string>;
  /** Selected auxiliary spaces keyed by parent room id → option values. */
  annexByRoom?: Record<string, string[]>;
  webcheckoutCartNumber?: string;
  /** Staff-only free-text note (e.g. work order confirmation number). Shown in the booking detail modal per `schema.detailsModal.showMemo`, `memoViewRoles`, and `memoEditRoles`. */
  memo?: string;
  // Individual service fields for pregame parsing
  equipment?: string;
  staffing?: string;
  cleaning?: string;
  // origin of the booking
  origin?: BookingOrigin;
};

/** Form field keys whose values are plain strings (excludes maps/booleans). */
export type StringInputKeys = {
  [K in keyof Inputs]: Inputs[K] extends string | undefined ? K : never;
}[keyof Inputs];

export type MediaCommonsServiceFlags = {
  staff?: boolean;
  equipment?: boolean;
  catering?: boolean;
  cleaning?: boolean;
  security?: boolean;
  setup?: boolean;
  furnishings?: boolean;
};

export type DepartmentType = {
  department: string;
  createdAt: string;
  departmentTier: string;
};

export enum MediaServices {
  AUDIO_TECH_103 = "(Garage 103) Request an audio technician",
  AUDIO_TECH_230 = "(Audio Lab 230) Request an audio technician",
  CAMPUS_MEDIA_SERVICES = "(Rooms 202 and 1201) Contact Campus Media to check out equipment or for technical/event support",
  CHECKOUT_EQUIPMENT = "Checkout Equipment",
  LIGHTING_TECH_103 = "(Garage 103) Request a lighting technician",
  LIGHTING_DMX = "(Rooms 220-224) Using DMX lights in ceiling grid",
}

export enum EquipmentServices {
  CHECKOUT_EQUIPMENT = "Checkout Equipment",
}

export enum StaffingServices {
  AUDIO_TECH_103 = "(Garage 103) Request an audio technician",
  AUDIO_TECH_230 = "(Audio Lab 230) Request an audio technician",
  CAMPUS_MEDIA_SERVICES = "(Rooms 202 and 1201) Contact Campus Media for technical/event support",
  LIGHTING_TECH_103 = "(Garage 103) Request a lighting technician",
  LIGHTING_DMX = "(Rooms 220-224) Using DMX lights in ceiling grid",
}

export enum CateringServices {
  OUTSIDE_CATERING = "Outside Catering",
  NYU_PLATED = "NYU Plated",
}

export enum CleaningServices {
  CBS_CLEANING = "CBS Cleaning Services",
}

export enum Days {
  Sunday = "Sunday",
  Monday = "Monday",
  Tuesday = "Tuesday",
  Wednesday = "Wednesday",
  Thursday = "Thursday",
  Friday = "Friday",
  Saturday = "Saturday",
}

export type OperationHours = {
  day: Days;
  open: number;
  close: number;
  isClosed: boolean;
  roomId?: string;
};

export type PaUser = {
  email: string;
  createdAt: string;
};

export enum PagePermission {
  BOOKING = "BOOKING",
  PA = "PA",
  LIAISON = "LIAISON",
  SERVICES = "SERVICES",
  ADMIN = "ADMIN",
  SUPER_ADMIN = "SUPER_ADMIN",
}

export enum PageContextLevel {
  USER = 0,
  PA,
  LIAISON,
  SERVICES,
  ADMIN,
}

export type BlackoutPeriod = {
  id?: string;
  name: string;
  startDate: Timestamp;
  endDate: Timestamp;
  startTime?: string; // Time in HH:mm format (e.g., "09:00")
  endTime?: string; // Time in HH:mm format (e.g., "17:00")
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
  roomIds?: string[]; // Optional resource IDs; empty/undefined applies to all resources
};

export type PolicySettings = {
  finalApproverEmail: string;
};

/** Tenant-wide announcement bar (Firestore `{tenant}-settings/siteBanner`). */
export type SiteBannerSettings = {
  enabled: boolean;
  message: string;
  /** Accent `#rrggbb` (text, icon, border, tint). */
  colorHex: string;
};

export enum Role {
  STUDENT = "Student",
  RESIDENT_FELLOW = "Resident/Fellow",
  FACULTY = "Faculty",
  ADMIN_STAFF = "Admin/Staff",
  CHAIR_PROGRAM_DIRECTOR = "Chair/Program Director",
}

export type RoomSetting = {
  roomId: string;
  name: string;
  capacity: string;
  calendarId: string;
  calendarRef?: any;
  needsSafetyTraining?: boolean; // Whether training is required for this resource
  trainingFormUrl?: string; // URL of the Google Form that tracks trained users
  trainingInfoUrl?: string; // URL shown to users to complete required training
  isWalkIn?: boolean;
  isWalkInCanBookTwo?: boolean;
  isEquipment?: boolean;
  services?:
    | string[]
    | import("@/components/src/client/routes/components/schemaTypes").ResourceServicesConfig;
  staffingServices?: string[]; // Specific staffing service options for this room
  staffingSections?: { name: string; indexes: number[] }[];
  // Auto-approval configuration
  autoApproval?: {
    /** Explicit enable/disable switch for auto-approval. */
    shouldAutoApprove?: boolean;
    minHour?: {
      admin: number;
      faculty: number;
      student: number;
    };
    maxHour?: {
      admin: number;
      faculty: number;
      student: number;
    };
    conditions?: {
      setup: boolean; // Allow auto-approval with setup requests
      equipment: boolean; // Allow auto-approval with equipment requests
      staffing: boolean; // Allow auto-approval with staffing requests
      catering: boolean; // Allow auto-approval with catering requests
      cleaning: boolean; // Allow auto-approval with cleaning requests
      security: boolean; // Allow auto-approval with security requests
      furnishings?: boolean; // Allow auto-approval with additional event furniture requests
    };
  };
  maxHour?: {
    student: number;
    faculty: number;
    admin: number;
    studentWalkIn: number;
    facultyWalkIn: number;
    adminWalkIn: number;
    studentVIP: number;
    facultyVIP: number;
    adminVIP: number;
  };
  minHour?: {
    student: number;
    faculty: number;
    admin: number;
    studentWalkIn: number;
    facultyWalkIn: number;
    adminWalkIn: number;
    studentVIP: number;
    facultyVIP: number;
    adminVIP: number;
  };
};

export type SafetyTraining = {
  id: string;
  email: string;
  completedAt: string;
};

export type Settings = {
  bookingTypes: BookingType[];
};

export type SubmitStatus = "none" | "submitting" | "success" | "error";

export interface NYUAuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

export interface TokenResponse {
  scope: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  id_token: string;
  access_token: string;
}

export interface NYUTokenCache {
  access_token: string;
  expires_at: number;
  token_type: string;
  lastUpdated: number;
  refresh_token?: string;
}

export interface AuthResult {
  isAuthenticated: boolean;
  token: string;
  expiresAt: string;
  error?: string;
}

export interface UserApiData {
  school_abbr?: string;
  school_name?: string;
  reporting_dept_code?: string;
  reporting_dept_name?: string;
  dept_code?: string;
  /** SYS dept codes from every identity record the person has. */
  dept_codes?: string[];
  /** RPT dept codes from every identity record the person has. */
  reporting_dept_codes?: string[];
  affiliation?: string;
  preferred_last_name?: string;
  affiliation_sub_type?: string;
  university_id?: string;
  netid_reachable?: string | null;
  netid?: string;
  primary_affiliation?: string;
  dept_name?: string;
  preferred_first_name?: string;
}

export type Filters = {
  dateRange: string | Date[];
  sortField: string;
  /**
   * Sort direction for the server-side fetch. Defaults to "desc". "All
   * Future" views pass "asc" so the LIMIT-bounded window holds the nearest
   * upcoming bookings instead of the farthest-future ones.
   */
  sortDirection?: "asc" | "desc";
  searchQuery?: string;
  /** Set on the USER /my-bookings view to scope server-side fetch to one user. */
  userEmail?: string;
};

export interface PreBanLog {
  id: string;
  bookingId: string;
  netId: string;
  lateCancelDate?: Timestamp;
  noShowDate?: Timestamp;
  excused?: boolean;
}

export interface BookingLog {
  id: string;
  bookingId: string;
  calendarEventId?: string;
  status: BookingStatusLabel;
  changedBy: string;
  changedAt: any;
  note?: any;
  requestNumber: number;
}

export enum BookingOrigin {
  USER = "user",
  ADMIN = "admin",
  WALK_IN = "walk-in",
  VIP = "vip",
  SYSTEM = "system",
  PREGAME = "pre-game",
}

export const formatOrigin = (
  origin: BookingOrigin | string | undefined,
): string => {
  if (!origin) return "User";
  switch (origin) {
    case BookingOrigin.USER:
      return "User";
    case BookingOrigin.ADMIN:
      return "Admin";
    case BookingOrigin.WALK_IN:
      return "Walk-In";
    case BookingOrigin.VIP:
      return "VIP";
    case BookingOrigin.SYSTEM:
      return "System";
    case BookingOrigin.PREGAME:
      return "Pregame";
    default:
      // fallback: capitalize first letter
      return origin.charAt(0).toUpperCase() + origin.slice(1);
  }
};

import { useCallback, useContext } from "react";
import { useParams, useRouter } from "next/navigation";
import { DEFAULT_TENANT } from "../../../../constants/tenants";
import { BookingOrigin, FormContextLevel, Inputs } from "../../../../types";
import {
  getServiceRooms,
  pruneServiceMapsToRooms,
} from "../../../../utils/resourceServicesUtils";
import { canAccessWebCheckout } from "../../../../utils/permissions";
import { isValidNetIdFormat } from "../../../../utils/validationHelpers";

import { DatabaseContext } from "../../components/Provider";
import { useTenantSchema } from "../../components/SchemaProvider";
import type { BookingDetailsSummaryBooking } from "../../components/bookingTable/BookingDetailsSummary";
import { BookingContext } from "../bookingProvider";
import { writeBookingProfile } from "../utils/bookingProfileCache";

function readSavedIdentity(body: unknown): {
  requestNumber?: number;
  status?: string;
} {
  if (!body || typeof body !== "object") return {};
  const record = body as { requestNumber?: unknown; status?: unknown };
  const parsedNumber =
    typeof record.requestNumber === "number"
      ? record.requestNumber
      : typeof record.requestNumber === "string" && record.requestNumber.trim()
        ? Number(record.requestNumber)
        : undefined;
  const requestNumber =
    parsedNumber != null && Number.isFinite(parsedNumber)
      ? parsedNumber
      : undefined;
  const status =
    typeof record.status === "string" && record.status.trim()
      ? record.status
      : undefined;
  return { requestNumber, status };
}

export default function useSubmitBooking(formContext: FormContextLevel) {
  const router = useRouter();
  const params = useParams();
  const tenant = (params?.tenant as string) || DEFAULT_TENANT;

  const {
    liaisonUsers,
    userEmail,
    reloadFutureBookings,
    fetchAllBookings,
    pagePermission,
    roomSettings,
    showMaintenanceMode,
  } = useContext(DatabaseContext);
  const {
    bookingCalendarInfo,
    department,
    role,
    selectedRooms,
    setBookingCalendarInfo,
    setSelectedRooms,
    setFormData,
    setIsDetailsValid,
    resetServiceRuleMemory,
    setCheckedAgreements,
    setServiceDecisions,
    setHasShownMocapModal,
    setSubmitting,
    setSubmittedBooking,
    error,
    setError,
    isBanned,
    needsSafetyTraining,
    isInBlackoutPeriod,
    annexByRoom,
    setAnnexByRoom,
  } = useContext(BookingContext);
  const { resources: schemaResources } = useTenantSchema();

  const isEdit = formContext === FormContextLevel.EDIT;
  const isWalkIn = formContext === FormContextLevel.WALK_IN;
  const isVIP = formContext === FormContextLevel.VIP;
  const isModification = formContext === FormContextLevel.MODIFICATION;

  const registerEvent = useCallback(
    async (data: Inputs, isAutoApproval: boolean, calendarEventId?: string) => {
      // Check if we have valid affiliation info
      // For "Other" department, we need the otherDepartment field to be filled
      const hasDepartment =
        department &&
        (department !== "Other" || // Regular department selection
          (department === "Other" && data?.otherDepartment?.trim())); // "Other" with manual entry
      const hasAffiliation = (role && hasDepartment) || isModification;

      console.log(
        `🚀 SUBMIT BOOKING [${tenant?.toUpperCase() || "UNKNOWN"}]:`,
        {
          tenant,
          isAutoApproval,
          formContext,
          isWalkIn,
          isVIP,
          isEdit,
          isModification,
          selectedRooms: selectedRooms?.map((r) => ({
            roomId: r.roomId,
            name: r.name,
            autoApproval: r.autoApproval,
          })),
          bookingDuration: bookingCalendarInfo
            ? `${((bookingCalendarInfo.end.getTime() - bookingCalendarInfo.start.getTime()) / (1000 * 60 * 60)).toFixed(1)} hours`
            : "Not set",
          formData: {
            title: data?.title,
            department,
            role,
            roomSetup: data?.roomSetup,
            mediaServices: data?.mediaServices,
            catering: data?.catering,
            hireSecurity: data?.hireSecurity,
          },
        },
      );

      if (
        !hasAffiliation ||
        selectedRooms.length === 0 ||
        !bookingCalendarInfo
      ) {
        // Detailed error logging for debugging
        const missingFields: string[] = [];
        if (!role) missingFields.push("role");
        if (!department) missingFields.push("department (from context)");
        if (department === "Other" && !data?.otherDepartment?.trim()) {
          missingFields.push(
            "otherDepartment (required when department is 'Other')",
          );
        }
        if (!hasDepartment) missingFields.push("valid department selection");
        if (!hasAffiliation)
          missingFields.push("affiliation (role + department)");
        if (selectedRooms.length === 0) missingFields.push("selectedRooms");
        if (!bookingCalendarInfo) missingFields.push("bookingCalendarInfo");

        console.error("❌ SUBMISSION BLOCKED - Missing required fields:", {
          missingFields,
          role,
          department,
          hasDepartment,
          hasAffiliation,
          selectedRoomsCount: selectedRooms.length,
          hasBookingCalendarInfo: !!bookingCalendarInfo,
          formData: {
            school: data?.school,
            otherSchool: data?.otherSchool,
            department: data?.department,
            otherDepartment: data?.otherDepartment,
          },
          isVIP,
          isWalkIn,
          isModification,
        });

        setError(
          new Error(`Missing required fields: ${missingFields.join(", ")}`),
        );
        setSubmitting("error");
        return "error";
      }

      // Check for blocking conditions
      if (isBanned) {
        setError(new Error("You are banned from booking"));
        setSubmitting("error");
        return "error";
      }

      if (needsSafetyTraining && !isModification) {
        setError(new Error("Safety training is required"));
        setSubmitting("error");
        return "error";
      }

      if (isInBlackoutPeriod) {
        setError(new Error("Selected date is within a blackout period"));
        setSubmitting("error");
        return "error";
      }

      if (isEdit && data.netId) {
        // block another person editing someone's booking
        if (`${data.netId}@nyu.edu` !== userEmail) {
          setSubmitting("error");
          return "error";
        }
      }

      if (isModification && !canAccessWebCheckout(pagePermission)) {
        // only PA / Services / Admin can modify an existing booking
        setSubmitting("error");
        return "error";
      }

      let email: string;
      setSubmitting("submitting");
      if (
        (isWalkIn || isModification || isVIP) &&
        (data.walkInNetId || data.netId)
      ) {
        // For walk-ins, use walkInNetId (the person using the space), not the PA's ID
        const netIdToUse = data.walkInNetId || data.netId;
        email = `${netIdToUse}@nyu.edu`;
      } else {
        email = userEmail || data.missingEmail;
      }

      const requestParams = ((): {
        endpoint: string;
        method: "POST" | "PUT";
        body?: object;
      } => {
        switch (formContext) {
          case FormContextLevel.EDIT:
            return {
              endpoint: "/api/bookings/edit",
              method: "PUT",
              body: { calendarEventId, allRooms: roomSettings },
            };
          case FormContextLevel.MODIFICATION:
            return {
              endpoint: "/api/bookings/modification",
              method: "PUT",
              body: {
                calendarEventId,
                allRooms: roomSettings,
              },
            };
          case FormContextLevel.WALK_IN:
          case FormContextLevel.VIP:
            return {
              endpoint: "/api/bookingsDirect",
              method: "POST",
              body: {
                requestedBy: userEmail,
              },
            };
          default:
            return {
              endpoint: "/api/bookings",
              method: "POST",
            };
        }
      })();

      // Extract conditional fields to reduce duplication
      const modificationFields = (isEdit || isModification) && {
        modifiedBy: userEmail,
      };

      // Convert sponsorEmail from NetID format to email format if needed
      // The form accepts NetID (e.g., "abc123") but the field should store email format
      const finalAnnexByRoom = data.annexByRoom ?? annexByRoom ?? {};
      // Per-room service answers survive in the form after a room or annex is
      // unchecked; keep only the rooms that are actually being booked.
      const serviceRooms = getServiceRooms(
        selectedRooms,
        finalAnnexByRoom,
        schemaResources ?? [],
      );
      const transformedData = {
        ...pruneServiceMapsToRooms(data, serviceRooms),
        annexByRoom: finalAnnexByRoom,
        sponsorEmail:
          data.sponsorEmail && isValidNetIdFormat(data.sponsorEmail)
            ? `${data.sponsorEmail}@nyu.edu`
            : data.sponsorEmail,
      };

      const requestBody = {
        origin: isVIP ? BookingOrigin.VIP : BookingOrigin.WALK_IN,
        type: isVIP ? BookingOrigin.VIP : BookingOrigin.WALK_IN,
        email,
        selectedRooms,
        bookingCalendarInfo,
        liaisonUsers,
        data: transformedData,
        isAutoApproval,
        // Add modifiedBy as a top-level parameter for edit/modification context
        ...modificationFields,
        ...(requestParams.body ?? {}),
      };

      console.log(
        `📡 SENDING REQUEST [${tenant?.toUpperCase() || "UNKNOWN"}]:`,
        {
          endpoint: requestParams.endpoint,
          method: requestParams.method,
          tenant,
          isAutoApproval,
          email,
          requestBody,
        },
      );

      return fetch(requestParams.endpoint, {
        method: requestParams.method,
        headers: {
          "Content-Type": "application/json",
          "x-tenant": tenant,
        },
        body: JSON.stringify(requestBody),
      })
        .then(async (res) => {
          console.log(
            `📨 API RESPONSE [${tenant?.toUpperCase() || "UNKNOWN"}]:`,
            {
              status: res.status,
              statusText: res.statusText,
              endpoint: requestParams.endpoint,
              isAutoApproval,
            },
          );

          if (res.status === 409) {
            setError(new Error("Booking time slot is no longer available"));
            setSubmitting("error");
            return "error" as const;
          }

          if (!res.ok) {
            // Handle other error status codes
            let errorMessage =
              "Sorry, an error occurred while submitting this request";
            let maintenanceMode = res.status === 503;
            let maintenanceMessage = "";
            try {
              const errorData = (await res.json()) as {
                error?: string;
                message?: string;
                maintenanceMode?: boolean;
              };
              const serverMessage = errorData.error ?? errorData.message;
              if (serverMessage) {
                errorMessage = serverMessage;
                maintenanceMessage = serverMessage;
              }
              maintenanceMode =
                maintenanceMode || errorData.maintenanceMode === true;
            } catch (e) {
              // If response is not JSON, use default message
            }
            if (maintenanceMode) {
              showMaintenanceMode(maintenanceMessage);
              return "error" as const;
            }
            setError(new Error(errorMessage));
            setSubmitting("error");
            return "error" as const;
          }

          if (formContext === FormContextLevel.FULL_FORM) {
            writeBookingProfile(tenant, userEmail, {
              ...data,
              department,
              role,
            });
          }

          try {
            let saved: unknown = {};
            try {
              saved = await res.json();
            } catch {
              saved = {};
            }
            const identity = readSavedIdentity(saved);
            const roomId = selectedRooms
              .map((room) => String(room.roomId).trim())
              .filter((id) => id.length > 0)
              .join(", ");
            const origin = isVIP
              ? BookingOrigin.VIP
              : isWalkIn
                ? BookingOrigin.WALK_IN
                : (transformedData.origin ?? BookingOrigin.USER);
            const summary: BookingDetailsSummaryBooking = {
              ...transformedData,
              email,
              roomId,
              startDate: new Date(bookingCalendarInfo.start).toISOString(),
              endDate: new Date(bookingCalendarInfo.end).toISOString(),
              origin,
              requestNumber: identity.requestNumber,
              status: identity.status,
            };
            setSubmittedBooking(summary);
          } catch (summaryError) {
            console.error(
              "Failed to build confirmation summary:",
              summaryError,
            );
          }
          // clear stored booking data after submit confirmation
          setBookingCalendarInfo(undefined);
          setSelectedRooms([]);
          setAnnexByRoom({});
          setFormData(undefined);
          setIsDetailsValid(false);
          resetServiceRuleMemory();
          setCheckedAgreements({});
          setServiceDecisions({});
          setHasShownMocapModal(false);

          // Edit and modification return to a dashboard that may be searched.
          // Refetch with those filters instead of replacing the list with
          // every future booking.
          if (isEdit || isModification) {
            // The booking already succeeded. A failed refresh must not reject
            // after that; fetchBookings logs and rethrows.
            void Promise.resolve(fetchAllBookings(false)).catch(() => {});
          } else {
            reloadFutureBookings();
          }
          setSubmitting("success");
          return "success" as const;
        })
        .catch((error) => {
          console.error("Error submitting booking:", error);
          setError(
            new Error("Sorry, an error occurred while submitting this request"),
          );
          setSubmitting("error");
          return "error" as const;
        });
    },
    [
      bookingCalendarInfo,
      selectedRooms,
      annexByRoom,
      schemaResources,
      liaisonUsers,
      userEmail,
      router,
      reloadFutureBookings,
      fetchAllBookings,
      showMaintenanceMode,
      department,
      role,
      setSubmittedBooking,
      isVIP,
      isWalkIn,
      formContext,
      tenant,
    ],
  );

  return registerEvent;
}

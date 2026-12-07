"use client";

import { Box, Button, Typography } from "@mui/material";
import { styled } from "@mui/material/styles";
import { useRouter, useParams } from "next/navigation";
import { useContext, useEffect, useMemo, useRef } from "react";
import { useForm } from "react-hook-form";
import { DEFAULT_TENANT } from "../../../../constants/tenants";
import {
  Department,
  FormContextLevel,
  Inputs,
  Role,
  UserApiData,
} from "../../../../types";
import { matchIdentityToProgram } from "../../../../utils/nyuIdentityMatch";
import { useAuth } from "../../components/AuthProvider";
import { DatabaseContext } from "../../components/Provider";
import { BookingContext } from "../bookingProvider";
import {
  BookingFormDropdown,
  BookingFormTextField,
} from "../components/BookingFormInputs";
import Dropdown from "../components/Dropdown";
import { useTenantSchema } from "../../components/SchemaProvider";
import { readBookingProfile } from "../utils/bookingProfileCache";

const Center = styled(Box)`
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
`;

const Container = styled(Box)(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  borderRadius: "4px",
  border: `1px solid ${theme.palette.divider}`,
}));

export const mapAffiliationToRole = (
  roleMapping: Record<string, string[]>,
  affiliation?: string,
): Role | undefined => {
  if (!affiliation) return undefined;

  const normalizedAffiliation = affiliation.toUpperCase();

  for (const [role, affiliations] of Object.entries(roleMapping)) {
    if (affiliations.includes(normalizedAffiliation)) {
      return role as Role;
    }
  }

  return undefined;
};

/**
 * Department to pre-select from an NYU Identity record, using the tenant's
 * program mapping (the same codes that decide ITP tenant access). Returns the
 * schema's program key, or undefined when nothing matches so the user picks.
 */
export const mapIdentityToDepartment = (
  programMapping: Record<string, string[]>,
  identity?: Pick<
    UserApiData,
    "dept_code" | "reporting_dept_code" | "dept_codes" | "reporting_dept_codes"
  >,
): Department | undefined =>
  matchIdentityToProgram(programMapping, identity) as Department | undefined;

interface Props {
  calendarEventId?: string;
  formContext?: FormContextLevel;
}

export default function UserRolePage({
  calendarEventId,
  formContext = FormContextLevel.FULL_FORM,
}: Props) {
  const { formData, role, department, setDepartment, setRole, setFormData } =
    useContext(BookingContext);
  const { userApiData, userApiStatus, userEmail } = useContext(DatabaseContext);
  const router = useRouter();
  const { user } = useAuth();
  const { tenant } = useParams<{ tenant: string }>();
  const tenantSchema = useTenantSchema();

  const {
    control,
    trigger,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Inputs>({
    defaultValues: {
      ...formData,
    },
    mode: "onBlur",
  });

  const watchedFields = watch();
  const prevWatchedFieldsRef = useRef<Inputs | undefined>(undefined);
  const affiliationPrefilled = useRef(false);
  const showOther = department === Department.OTHER;

  const isVIP = formContext === FormContextLevel.VIP;
  const isWalkIn = formContext === FormContextLevel.WALK_IN;

  const prefix = isVIP ? "VIP" : isWalkIn ? "Walk-In" : "";
  const affiliationTitle = prefix ? `${prefix} Affiliation` : "Affiliation";

  const formatFieldLabel = (label: string) => `${prefix} ${label}`.trim();

  const schemaSchoolMapping = tenantSchema.mappings?.school || {};

  const mappingValuesToArray = (val: any): string[] => {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    if (typeof val === "object") {
      return Object.values(val).filter(
        (v) => typeof v === "string" && v.trim() !== "",
      ) as string[];
    }
    return [];
  };

  const isOtherSchool = (val?: string) => {
    if (!val) return false;
    return val.trim().toLowerCase() === "other";
  };

  const derivedSchoolOptions = useMemo(() => {
    const keys = Object.keys(schemaSchoolMapping);
    const hasOther = keys.some(isOtherSchool);
    if (hasOther) {
      return keys;
    }
    return keys.length > 0 ? [...keys, "Other"] : ["Other"];
  }, [schemaSchoolMapping]);

  const departmentOptions = useMemo(() => {
    const allDepartments = Object.keys(tenantSchema.mappings?.program || {});
    const selectedSchool = watchedFields.school;

    if (isOtherSchool(selectedSchool)) {
      return allDepartments;
    }

    let filtered: string[];
    if (selectedSchool && schemaSchoolMapping[selectedSchool]) {
      const allowedDepts = new Set(
        mappingValuesToArray(schemaSchoolMapping[selectedSchool]),
      );
      filtered = allDepartments.filter((dept) => allowedDepts.has(dept));
    } else {
      filtered = allDepartments;
    }

    const hasOther = filtered.includes("Other");
    return hasOther ? filtered : [...filtered, "Other"];
  }, [
    tenantSchema.mappings?.program,
    watchedFields.school,
    schemaSchoolMapping,
  ]);

  useEffect(() => {
    if (department && !departmentOptions.includes(department)) {
      setDepartment("" as any);
    }
  }, [department, departmentOptions, setDepartment]);

  useEffect(() => {
    if (
      !watchedFields.school &&
      department &&
      department !== Department.OTHER
    ) {
      const matchingSchools: string[] = [];
      for (const [schoolName, depts] of Object.entries(schemaSchoolMapping)) {
        const deptList = mappingValuesToArray(depts);
        if (deptList.includes(department)) {
          matchingSchools.push(schoolName);
        }
      }
      if (matchingSchools.length === 1) {
        setValue("school", matchingSchools[0]);
        setFormData({
          ...watchedFields,
          school: matchingSchools[0],
          department,
        });
      }
    }
  }, [
    department,
    watchedFields.school,
    schemaSchoolMapping,
    setValue,
    setFormData,
    watchedFields,
  ]);

  useEffect(() => {
    if (!user) {
      router.push(tenant ? `/${tenant}/signin` : "/signin");
      return;
    }

    // Affiliation comes from the signed-in requester. Editing or modifying
    // someone else's booking, and VIP or walk-in requests, must not pick up
    // this user's identity or last booking.
    if (formContext !== FormContextLevel.FULL_FORM) return;

    const mappedRole = userApiData
      ? mapAffiliationToRole(
          tenantSchema.mappings.role,
          userApiData.affiliation_sub_type,
        )
      : undefined;
    const profile = readBookingProfile(tenant || DEFAULT_TENANT, userEmail);
    const cachedRole = tenantSchema.roles.includes(profile.role as Role)
      ? (profile.role as Role)
      : undefined;
    const cachedDepartment =
      profile.department === Department.OTHER ||
      profile.department in (tenantSchema.mappings.program ?? {})
        ? (profile.department as Department)
        : undefined;

    // An unmapped identity no longer comes back as Other. A department the
    // user picked last time fills that gap; a real Other match still yields
    // to that saved department.
    const apiDepartment = userApiData
      ? mapIdentityToDepartment(
          tenantSchema.mappings.program,
          userApiData,
        )
      : undefined;
    const mappedDepartment =
      apiDepartment === Department.OTHER && cachedDepartment
        ? undefined
        : apiDepartment;

    if (mappedRole && !role) {
      setRole(mappedRole);
    }

    if (mappedDepartment && !department) {
      setDepartment(mappedDepartment);
    }

    // Once the identity API has settled, the affiliation from the last
    // booking fills whatever it could not map. Answers already on the page
    // are left alone.
    if (userApiStatus !== "loaded" && userApiStatus !== "error") return;
    if (affiliationPrefilled.current) return;
    affiliationPrefilled.current = true;
    if (getValues("school")) return;

    if (!role && !mappedRole && cachedRole) setRole(cachedRole);

    const nextDepartment = department ?? mappedDepartment ?? cachedDepartment;

    const cachedSchool = profile.school;
    const schoolFitsDepartment =
      !!cachedSchool &&
      (isOtherSchool(cachedSchool)
        ? !nextDepartment || nextDepartment === Department.OTHER
        : nextDepartment === Department.OTHER ||
          mappingValuesToArray(schemaSchoolMapping[cachedSchool]).includes(
            nextDepartment,
          ));
    if (!schoolFitsDepartment) {
      if (nextDepartment && !department && !mappedDepartment) {
        setDepartment(nextDepartment);
      }
      return;
    }

    setValue("school", cachedSchool);
    if (isOtherSchool(cachedSchool)) {
      setValue("otherSchool", profile.otherSchool ?? "");
      setValue("otherDepartment", profile.otherDepartment ?? "");
      setDepartment(Department.OTHER);
    } else {
      if (nextDepartment === Department.OTHER) {
        setValue("otherDepartment", profile.otherDepartment ?? "");
      }
      if (nextDepartment && !department && !mappedDepartment) {
        setDepartment(nextDepartment);
      }
    }
  }, [userApiData, userApiStatus, user, formContext]);

  useEffect(() => {
    const haveWatchedFieldsChanged =
      !prevWatchedFieldsRef.current ||
      prevWatchedFieldsRef.current.otherDepartment !==
        watchedFields.otherDepartment ||
      prevWatchedFieldsRef.current.school !== watchedFields.school ||
      prevWatchedFieldsRef.current.otherSchool !== watchedFields.otherSchool;

    if (haveWatchedFieldsChanged) {
      // When school is "Other", ensure department context is also set to "Other"
      // and include the department in formData for consistency
      const formDataToSet = {
        ...watchedFields,
        // Ensure department is included in formData when school is "Other"
        department: isOtherSchool(watchedFields.school)
          ? Department.OTHER
          : watchedFields.department,
      };
      setFormData(formDataToSet);
      prevWatchedFieldsRef.current = watchedFields;

      console.log("📝 UserRolePage formData updated:", {
        school: watchedFields.school,
        otherSchool: watchedFields.otherSchool,
        department: formDataToSet.department,
        otherDepartment: watchedFields.otherDepartment,
        isSchoolOther: isOtherSchool(watchedFields.school),
      });
    }
  }, [watchedFields, setFormData]);

  const getDisabled = () => {
    // Always require school to be selected first
    if (!hasSelectedSchool) {
      return true;
    }

    if (isOtherSchool(watchedFields.school)) {
      return (
        !watchedFields.otherSchool?.trim() ||
        !watchedFields.otherDepartment?.trim() ||
        !role
      );
    }

    if (showOther && !watchedFields.otherDepartment) {
      return true;
    }

    return !role || !department;
  };

  const hasSelectedSchool = !!(
    watchedFields.school && watchedFields.school !== ""
  );
  const isSchoolOther = isOtherSchool(watchedFields.school);
  const isDepartmentSelected = !!department;

  let isDepartmentStepComplete = false;
  if (isSchoolOther) {
    isDepartmentStepComplete = !!(
      watchedFields.otherSchool?.trim() && watchedFields.otherDepartment?.trim()
    );
  } else if (showOther) {
    isDepartmentStepComplete = !!watchedFields.otherDepartment?.trim();
  } else {
    isDepartmentStepComplete = isDepartmentSelected;
  }

  const handleNextClick = () => {
    if (formContext === FormContextLevel.EDIT && calendarEventId != null) {
      router.push(`/${tenant}/edit/selectRoom/${calendarEventId}`);
    } else {
      router.push(
        isWalkIn
          ? `/${tenant}/walk-in/selectRoom`
          : isVIP
            ? `/${tenant}/vip/selectRoom`
            : `/${tenant}/book/selectRoom`,
      );
    }
  };

  return (
    <Center>
      <Container
        padding={4}
        margin={3}
        marginTop={6}
        width={{ xs: "100%", md: "50%" }}
      >
        <Typography fontWeight={500}>{affiliationTitle}</Typography>
        <>
          <Dropdown
            value={watchedFields.school || ""}
            updateValue={(newSchool) => {
              setValue("school", newSchool);

              // When "Other" school is selected, automatically set department to "Other"
              // This ensures hasAffiliation check passes in useSubmitBooking
              if (isOtherSchool(newSchool)) {
                setDepartment(Department.OTHER);
                setFormData({
                  ...watchedFields,
                  school: newSchool,
                  department: Department.OTHER,
                });
                console.log(
                  "📝 School set to 'Other' - automatically setting department to 'Other'",
                );
              } else {
                // Reset department when changing to a non-Other school
                setDepartment(undefined as any);
                setFormData({
                  ...watchedFields,
                  school: newSchool,
                  department: "",
                });
              }
            }}
            options={derivedSchoolOptions}
            placeholder="Choose a School"
            dataTestId="school-select"
            sx={{ marginTop: 4 }}
          />
        </>
        {hasSelectedSchool && (
          <>
            {isSchoolOther ? (
              <>
                <BookingFormTextField
                  id="otherSchool"
                  label={formatFieldLabel("School")}
                  containerSx={{ marginBottom: 2, marginTop: 1, width: "100%" }}
                  fieldSx={{}}
                  required={true}
                  {...{ control, errors, trigger }}
                />
                <BookingFormTextField
                  id="otherDepartment"
                  label={formatFieldLabel("Department")}
                  containerSx={{ marginBottom: 2, marginTop: 1, width: "100%" }}
                  fieldSx={{}}
                  required={true}
                  {...{ control, errors, trigger }}
                />
              </>
            ) : (
              <>
                <Dropdown
                  value={department}
                  updateValue={setDepartment}
                  options={departmentOptions}
                  placeholder="Choose a Department"
                  dataTestId="department-select"
                  sx={{ marginTop: 4 }}
                />
                {showOther && (
                  <BookingFormTextField
                    id="otherDepartment"
                    label={formatFieldLabel("Department")}
                    containerSx={{
                      marginBottom: 2,
                      marginTop: 1,
                      width: "100%",
                    }}
                    fieldSx={{}}
                    required={true}
                    {...{ control, errors, trigger }}
                  />
                )}
              </>
            )}
          </>
        )}
        {isDepartmentStepComplete && (
          <Dropdown
            value={role}
            updateValue={(newRole) => {
              setRole(newRole as Role);
            }}
            options={tenantSchema.roles}
            placeholder="Choose a Role"
            dataTestId="role-select"
            sx={{ marginTop: 4 }}
          />
        )}
        <Button
          onClick={handleNextClick}
          variant="contained"
          color="primary"
          disabled={getDisabled()}
          sx={{ marginTop: 6 }}
        >
          Next
        </Button>
      </Container>
    </Center>
  );
}


"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  assignSchoolToStaff,
  endSchoolStaffAssignment,
  type SchoolActionState,
} from "./actions";

type School = {
  id: string;
  name: string;
  school_code: string | null;
  is_active: boolean;
};

type Assignment = {
  id: string;
  profile_id: string;
  school_id: string;
  assigned_by: string;
  assigned_at: string;
};

type StaffProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
};

type SchoolAssignmentManagerProps = {
  schools: School[];
  assignments: Assignment[];
  eligibleStaff: StaffProfile[];
  assignedProfiles: StaffProfile[];
};

const initialState: SchoolActionState = {
  success: false,
  message: "",
};

// =========================================================
// ASSIGN / REASSIGN STAFF MODAL
// =========================================================

function AssignStaffModal({
  school,
  eligibleStaff,
  currentStaff,
  onClose,
}: {
  school: School;
  eligibleStaff: StaffProfile[];
  currentStaff?: StaffProfile;
  onClose: () => void;
}) {
  const router = useRouter();

  const [state, formAction, pending] = useActionState(
    assignSchoolToStaff,
    initialState
  );

  const isReassignment = Boolean(currentStaff);

  const availableStaff = eligibleStaff.filter(
    (staff) => staff.id !== currentStaff?.id
  );

  useEffect(() => {
    if (state.success) {
      router.refresh();
      onClose();
    }
  }, [state.success, router, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-staff-title"
        className="w-full max-w-lg rounded-2xl bg-white shadow-xl"
      >
        <div className="border-b border-gray-200 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3
                id="assign-staff-title"
                className="text-lg font-bold text-gray-900"
              >
                {isReassignment
                  ? "Reassign School"
                  : "Assign Staff Member"}
              </h3>

              <p className="mt-1 text-sm text-gray-500">
                {school.name}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              aria-label="Close assignment form"
              className="rounded-lg px-2 py-1 text-xl text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
            >
              ×
            </button>
          </div>
        </div>

        <form action={formAction} className="space-y-5 p-6">
          <input
            type="hidden"
            name="schoolId"
            value={school.id}
          />

          {isReassignment && currentStaff && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Currently Assigned Staff
              </p>

              <p className="mt-1 font-semibold text-gray-900">
                {currentStaff.full_name || "Unnamed Staff"}
              </p>

              <p className="mt-1 text-sm text-gray-600">
                {currentStaff.email || "No email provided"}
              </p>

              <p className="mt-3 text-sm text-amber-800">
                Confirming this change will end the current assignment
                and create a new assignment for the selected Staff member.
              </p>
            </div>
          )}

          <div>
            <label
              htmlFor="staffId"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {isReassignment
                ? "Select Replacement Staff Member"
                : "Select Staff Member"}
            </label>

            <select
              id="staffId"
              name="staffId"
              required
              defaultValue=""
              disabled={pending}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-100"
            >
              <option value="" disabled>
                Choose a Staff member
              </option>

              {availableStaff.map((staff) => (
                <option key={staff.id} value={staff.id}>
                  {staff.full_name || "Unnamed Staff"}
                  {staff.email ? ` — ${staff.email}` : ""}
                </option>
              ))}
            </select>

            {availableStaff.length === 0 && (
              <p className="mt-2 text-sm text-amber-700">
                No other eligible Staff members are currently available.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="assignmentReason"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {isReassignment
                ? "Reason for Reassignment"
                : "Assignment Reason"}
            </label>

            <textarea
              id="assignmentReason"
              name="reason"
              required
              minLength={5}
              maxLength={1000}
              rows={4}
              disabled={pending}
              placeholder={
                isReassignment
                  ? "Explain why responsibility is being transferred..."
                  : "Explain why this Staff member is being assigned to this school..."
              }
              className="w-full resize-y rounded-lg border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-100"
            />

            <p className="mt-1 text-xs text-gray-500">
              Required: 5–1,000 characters. This reason will be
              preserved in the assignment history.
            </p>
          </div>

          {state.message && (
            <div
              role="alert"
              className={`rounded-lg px-4 py-3 text-sm ${
                state.success
                  ? "bg-green-50 text-green-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {state.message}
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={pending || availableStaff.length === 0}
              className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending
                ? "Processing..."
                : isReassignment
                  ? "Confirm Reassignment"
                  : "Confirm Assignment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =========================================================
// END ASSIGNMENT MODAL
// =========================================================

function EndAssignmentModal({
  school,
  currentStaff,
  onClose,
}: {
  school: School;
  currentStaff: StaffProfile;
  onClose: () => void;
}) {
  const router = useRouter();

  const [state, formAction, pending] = useActionState(
    endSchoolStaffAssignment,
    initialState
  );

  useEffect(() => {
    if (state.success) {
      router.refresh();
      onClose();
    }
  }, [state.success, router, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-assignment-title"
        className="w-full max-w-lg rounded-2xl bg-white shadow-xl"
      >
        <div className="border-b border-gray-200 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3
                id="end-assignment-title"
                className="text-lg font-bold text-gray-900"
              >
                End Staff Assignment
              </h3>

              <p className="mt-1 text-sm text-gray-500">
                {school.name}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              aria-label="Close end assignment form"
              className="rounded-lg px-2 py-1 text-xl text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
            >
              ×
            </button>
          </div>
        </div>

        <form action={formAction} className="space-y-5 p-6">
          <input
            type="hidden"
            name="schoolId"
            value={school.id}
          />

          <div className="rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
              Assignment Being Ended
            </p>

            <p className="mt-1 font-semibold text-gray-900">
              {currentStaff.full_name || "Unnamed Staff"}
            </p>

            <p className="mt-1 text-sm text-gray-600">
              {currentStaff.email || "No email provided"}
            </p>

            <p className="mt-3 text-sm text-red-800">
              This action will end this Staff member's responsibility
              for the school. The school will remain active but will
              become unassigned.
            </p>
          </div>

          <div>
            <label
              htmlFor="endAssignmentReason"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Reason for Ending Assignment
            </label>

            <textarea
              id="endAssignmentReason"
              name="reason"
              required
              minLength={5}
              maxLength={1000}
              rows={4}
              disabled={pending}
              placeholder="Explain why this Staff assignment is being ended..."
              className="w-full resize-y rounded-lg border border-gray-300 px-3 py-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-100"
            />

            <p className="mt-1 text-xs text-gray-500">
              Required: 5–1,000 characters. This reason will be
              permanently preserved in the assignment history.
            </p>
          </div>

          {state.message && (
            <div
              role="alert"
              className={`rounded-lg px-4 py-3 text-sm ${
                state.success
                  ? "bg-green-50 text-green-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {state.message}
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Ending Assignment..." : "Confirm End Assignment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =========================================================
// SCHOOL ASSIGNMENT MANAGER
// =========================================================

export default function SchoolAssignmentManager({
  schools,
  assignments,
  eligibleStaff,
  assignedProfiles,
}: SchoolAssignmentManagerProps) {
  const [selectedSchool, setSelectedSchool] =
    useState<School | null>(null);

  const [selectedCurrentStaff, setSelectedCurrentStaff] =
    useState<StaffProfile | null>(null);

  const [endAssignmentTarget, setEndAssignmentTarget] =
    useState<{
      school: School;
      staff: StaffProfile;
    } | null>(null);

  const activeSchools = schools.filter(
    (school) => school.is_active
  );

  const inactiveSchools = schools.filter(
    (school) => !school.is_active
  );

  const assignedSchoolIds = new Set(
    assignments.map((assignment) => assignment.school_id)
  );

  const unassignedSchools = activeSchools.filter(
    (school) => !assignedSchoolIds.has(school.id)
  );

  const schoolMap = new Map(
    schools.map((school) => [school.id, school])
  );

  const staffMap = new Map(
    assignedProfiles.map((staff) => [staff.id, staff])
  );

  function closeAssignmentModal() {
    setSelectedSchool(null);
    setSelectedCurrentStaff(null);
  }

  function openAssignment(school: School) {
    setSelectedCurrentStaff(null);
    setSelectedSchool(school);
  }

  function openReassignment(
    school: School,
    currentStaff: StaffProfile
  ) {
    setSelectedCurrentStaff(currentStaff);
    setSelectedSchool(school);
  }

  function openEndAssignment(
    school: School,
    currentStaff: StaffProfile
  ) {
    setEndAssignmentTarget({
      school,
      staff: currentStaff,
    });
  }

  return (
    <section className="space-y-6">
      {/* Section heading */}
      <div>
        <h2 className="text-xl font-bold text-gray-900">
          School Assignments
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Manage Staff responsibility for officially registered MEBP schools.
        </p>
      </div>

      {/* Assignment statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Active Assignments
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {assignments.length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Unassigned Schools
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {unassignedSchools.length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Eligible Staff
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {eligibleStaff.length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Inactive Schools
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {inactiveSchools.length}
          </p>
        </div>
      </div>

      {/* Current assignments */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-5 py-4">
          <h3 className="font-semibold text-gray-900">
            Current Staff Assignments
          </h3>

          <p className="mt-1 text-sm text-gray-500">
            Schools and the Staff members currently responsible for them.
          </p>
        </div>

        {assignments.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <h4 className="font-semibold text-gray-900">
              No active assignments
            </h4>

            <p className="mt-2 text-sm text-gray-500">
              Staff assignments will appear here once an administrator
              assigns a Staff member to a school.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-5 py-3 font-medium">School</th>
                  <th className="px-5 py-3 font-medium">Staff Member</th>
                  <th className="px-5 py-3 font-medium">Email</th>
                  <th className="px-5 py-3 font-medium">Phone</th>
                  <th className="px-5 py-3 font-medium">Assigned Date</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {assignments.map((assignment) => {
                  const school = schoolMap.get(
                    assignment.school_id
                  );

                  const staff = staffMap.get(
                    assignment.profile_id
                  );

                  return (
                    <tr
                      key={assignment.id}
                      className="hover:bg-gray-50"
                    >
                      <td className="px-5 py-4 font-medium text-gray-900">
                        {school?.name ?? "Unknown school"}
                      </td>

                      <td className="px-5 py-4 text-gray-700">
                        {staff?.full_name || "Not provided"}
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {staff?.email || "—"}
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {staff?.phone || "—"}
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {new Date(
                          assignment.assigned_at
                        ).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          timeZone: "UTC",
                        })}
                      </td>

                      <td className="px-5 py-4">
                        <span className="inline-flex rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                          Active
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        {school && staff ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                openReassignment(school, staff)
                              }
                              className="whitespace-nowrap rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 transition hover:border-gray-500 hover:bg-gray-50"
                            >
                              Reassign Staff
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openEndAssignment(school, staff)
                              }
                              className="whitespace-nowrap rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 transition hover:border-red-400 hover:bg-red-50"
                            >
                              End Assignment
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">
                            Unavailable
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Unassigned schools */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-5 py-4">
          <h3 className="font-semibold text-gray-900">
            Unassigned Active Schools
          </h3>

          <p className="mt-1 text-sm text-gray-500">
            Active registered schools that currently have no Staff member assigned.
          </p>
        </div>

        {unassignedSchools.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-gray-500">
            All active schools currently have Staff assignments.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {unassignedSchools.map((school) => (
              <div
                key={school.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="font-medium text-gray-900">
                    {school.name}
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    {school.school_code || "No school code"}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                    Unassigned
                  </span>

                  <button
                    type="button"
                    onClick={() => openAssignment(school)}
                    className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-gray-800"
                  >
                    Assign Staff
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Assign / Reassign modal */}
      {selectedSchool && (
        <AssignStaffModal
          key={`${selectedSchool.id}-${selectedCurrentStaff?.id ?? "new"}`}
          school={selectedSchool}
          eligibleStaff={eligibleStaff}
          currentStaff={selectedCurrentStaff ?? undefined}
          onClose={closeAssignmentModal}
        />
      )}

      {/* End assignment modal */}
      {endAssignmentTarget && (
        <EndAssignmentModal
          key={endAssignmentTarget.school.id}
          school={endAssignmentTarget.school}
          currentStaff={endAssignmentTarget.staff}
          onClose={() => setEndAssignmentTarget(null)}
        />
      )}
    </section>
  );
}

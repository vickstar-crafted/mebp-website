
"use client";

import { useMemo, useState } from "react";

type School = {
  id: string;
  name: string;
};

type HistoryRecord = {
  id: number;
  school_id: string;
  previous_assignment_id: string | null;
  new_assignment_id: string | null;
  previous_staff_id: string | null;
  new_staff_id: string | null;
  action: string;
  changed_by: string;
  reason: string;
  created_at: string;
};

type HistoryProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
};

type SchoolAssignmentHistoryProps = {
  schools: School[];
  history: HistoryRecord[];
  historyProfiles: HistoryProfile[];
};

type ActionFilter =
  | "all"
  | "initial_assignment"
  | "reassignment"
  | "assignment_ended";

const actionLabels: Record<string, string> = {
  initial_assignment: "Initial Assignment",
  reassignment: "Reassignment",
  assignment_ended: "Assignment Ended",
};

const actionStyles: Record<string, string> = {
  initial_assignment: "bg-green-100 text-green-700",
  reassignment: "bg-blue-100 text-blue-700",
  assignment_ended: "bg-red-100 text-red-700",
};

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Invalid date";
  }

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
}

function getProfileName(
  profileId: string | null,
  profileMap: Map<string, HistoryProfile>
) {
  if (!profileId) return "—";

  const profile = profileMap.get(profileId);

  return profile?.full_name || "Unavailable";
}

export default function SchoolAssignmentHistory({
  schools,
  history,
  historyProfiles,
}: SchoolAssignmentHistoryProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [actionFilter, setActionFilter] =
    useState<ActionFilter>("all");

  const schoolMap = useMemo(
    () => new Map(schools.map((school) => [school.id, school])),
    [schools]
  );

  const profileMap = useMemo(
    () =>
      new Map(
        historyProfiles.map((profile) => [profile.id, profile])
      ),
    [historyProfiles]
  );

  const filteredHistory = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();

    return history.filter((record) => {
      const schoolName =
        schoolMap.get(record.school_id)?.name ?? "";

      const previousStaff = getProfileName(
        record.previous_staff_id,
        profileMap
      );

      const newStaff = getProfileName(
        record.new_staff_id,
        profileMap
      );

      const admin = getProfileName(
        record.changed_by,
        profileMap
      );

      const matchesSearch =
        !search ||
        [
          schoolName,
          previousStaff,
          newStaff,
          admin,
          record.reason,
          actionLabels[record.action] ?? record.action,
        ]
          .join(" ")
          .toLowerCase()
          .includes(search);

      const matchesAction =
        actionFilter === "all" ||
        record.action === actionFilter;

      return matchesSearch && matchesAction;
    });
  }, [
    history,
    searchTerm,
    actionFilter,
    schoolMap,
    profileMap,
  ]);

  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {/* Collapsible header */}
      <button
        type="button"
        onClick={() => setIsExpanded((current) => !current)}
        aria-expanded={isExpanded}
        aria-controls="school-assignment-history-content"
        className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left transition hover:bg-gray-50"
      >
        <div>
          <h3 className="font-semibold text-gray-900">
            Assignment History
          </h3>

          <p className="mt-1 text-sm text-gray-500">
            Review historical Staff assignments and administrative changes.
          </p>

          <p className="mt-2 text-xs font-medium text-gray-500">
            {history.length} historical{" "}
            {history.length === 1 ? "record" : "records"}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden text-sm font-semibold text-gray-700 sm:inline">
            {isExpanded ? "Hide History" : "View History"}
          </span>

          <svg
            className={`h-5 w-5 text-gray-500 transition-transform duration-200 ${
              isExpanded ? "rotate-180" : ""
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
      </button>

      {/* Expanded history content */}
      {isExpanded && (
        <div
          id="school-assignment-history-content"
          className="border-t border-gray-200"
        >
          {/* Search and filters */}
          <div className="grid gap-3 border-b border-gray-100 bg-gray-50 p-5 md:grid-cols-2">
            <div>
              <label
                htmlFor="assignment-history-search"
                className="mb-2 block text-sm font-medium text-gray-700"
              >
                Search History
              </label>

              <input
                id="assignment-history-search"
                type="search"
                value={searchTerm}
                onChange={(event) =>
                  setSearchTerm(event.target.value)
                }
                placeholder="Search school, Staff, Admin or reason..."
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
              />
            </div>

            <div>
              <label
                htmlFor="assignment-history-filter"
                className="mb-2 block text-sm font-medium text-gray-700"
              >
                Filter by Action
              </label>

              <select
                id="assignment-history-filter"
                value={actionFilter}
                onChange={(event) =>
                  setActionFilter(event.target.value as ActionFilter)
                }
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
              >
                <option value="all">All Actions</option>
                <option value="initial_assignment">
                  Initial Assignment
                </option>
                <option value="reassignment">
                  Reassignment
                </option>
                <option value="assignment_ended">
                  Assignment Ended
                </option>
              </select>
            </div>
          </div>

          {/* History records */}
          {history.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="font-medium text-gray-900">
                No assignment history yet
              </p>

              <p className="mt-2 text-sm text-gray-500">
                Assignment changes will appear here when they occur.
              </p>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="font-medium text-gray-900">
                No matching records found
              </p>

              <p className="mt-2 text-sm text-gray-500">
                Try changing your search or action filter.
              </p>

              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setActionFilter("all");
                }}
                className="mt-4 text-sm font-semibold text-gray-900 underline underline-offset-4"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between px-5 py-3">
                <p className="text-xs text-gray-500">
                  Showing {filteredHistory.length} of {history.length} records
                </p>
              </div>

              <div className="divide-y divide-gray-100">
                {filteredHistory.map((record) => {
                  const school = schoolMap.get(record.school_id);

                  const actionLabel =
                    actionLabels[record.action] ?? record.action;

                  const actionStyle =
                    actionStyles[record.action] ??
                    "bg-gray-100 text-gray-700";

                  return (
                    <article
                      key={record.id}
                      className="space-y-4 px-5 py-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h4 className="font-semibold text-gray-900">
                            {school?.name ?? "Unknown school"}
                          </h4>

                          <p className="mt-1 text-xs text-gray-500">
                            Record #{record.id}
                          </p>
                        </div>

                        <span
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${actionStyle}`}
                        >
                          {actionLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                            Previous Staff
                          </p>

                          <p className="mt-1 text-sm font-medium text-gray-900">
                            {getProfileName(
                              record.previous_staff_id,
                              profileMap
                            )}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                            New Staff
                          </p>

                          <p className="mt-1 text-sm font-medium text-gray-900">
                            {getProfileName(
                              record.new_staff_id,
                              profileMap
                            )}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                            Changed By
                          </p>

                          <p className="mt-1 text-sm font-medium text-gray-900">
                            {getProfileName(
                              record.changed_by,
                              profileMap
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-lg border border-gray-100 bg-gray-50 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                          Reason for Change
                        </p>

                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700">
                          {record.reason}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                        <span>
                          {formatDate(record.created_at)}
                        </span>

                        <span>
                          Administrative audit record
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}

          <div className="border-t border-gray-100 bg-gray-50 px-5 py-3">
            <p className="text-xs text-gray-500">
              Historical records are read-only and cannot be edited or deleted.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

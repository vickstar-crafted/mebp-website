
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";

import {
  approveSchoolRegistrationRequest,
  rejectSchoolRegistrationRequest,
  type SchoolReviewActionState,
} from "./registration-request-actions";

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
};

type RegistrationRequest = {
  id: string;
  submitted_by: string;
  name: string;
  school_code: string | null;
  contact_person: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  approved_school_id: string | null;
  created_at: string;
  updated_at: string;
  submitted_by_profile: Profile | null;
  reviewed_by_profile: Profile | null;
};

type ExistingSchool = {
  id: string;
  name: string;
  school_code: string | null;
};

type Props = {
  requests: RegistrationRequest[];
  schools: ExistingSchool[];
};

type Filter = "pending" | "approved" | "rejected" | "all";

const initialState: SchoolReviewActionState = {
  success: false,
  message: "",
};

function formatDate(value: string | null) {
  if (!value) return "—";

  return new Date(value).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getProfileName(profile: Profile | null) {
  if (!profile) return "Unknown user";

  return profile.full_name || profile.email || "Unknown user";
}

function StatusBadge({
  status,
}: {
  status: RegistrationRequest["status"];
}) {
  const styles = {
    pending: "bg-amber-50 text-amber-700 ring-amber-200",
    approved: "bg-green-50 text-green-700 ring-green-200",
    rejected: "bg-red-50 text-red-700 ring-red-200",
  };

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-medium capitalize ring-1 ring-inset ${styles[status]}`}
    >
      {status}
    </span>
  );
}

function RegistrationRequestCard({
  request,
  schools,
}: {
  request: RegistrationRequest;
  schools: ExistingSchool[];
}) {
  const router = useRouter();

  const [expanded, setExpanded] = useState(false);
  const [showRejectionForm, setShowRejectionForm] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");

  const [approvalState, approvalAction, approvalPending] =
    useActionState(approveSchoolRegistrationRequest, initialState);

  const [rejectionState, rejectionAction, rejectionPending] =
    useActionState(rejectSchoolRegistrationRequest, initialState);

  const approvalRefreshHandled = useRef(false);
  const rejectionRefreshHandled = useRef(false);

  useEffect(() => {
    if (approvalState.success && !approvalRefreshHandled.current) {
      approvalRefreshHandled.current = true;
      router.refresh();
    }
  }, [approvalState, router]);

  useEffect(() => {
    if (rejectionState.success && !rejectionRefreshHandled.current) {
      rejectionRefreshHandled.current = true;
      router.refresh();
    }
  }, [rejectionState, router]);

  const normalizedName = request.name.trim().toLowerCase();
  const normalizedCode = request.school_code?.trim().toLowerCase();

  const matchingName = schools.find(
    (school) => school.name.trim().toLowerCase() === normalizedName
  );

  const matchingCode = normalizedCode
    ? schools.find(
        (school) =>
          school.school_code?.trim().toLowerCase() === normalizedCode
      )
    : undefined;

  const location = [
    request.address,
    request.city,
    request.state,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <article className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-semibold text-gray-900">
              {request.name}
            </h3>
            <StatusBadge status={request.status} />
          </div>

          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-500">
            <span>
              Submitted by: {getProfileName(request.submitted_by_profile)}
            </span>

            <span>
              Submitted: {formatDate(request.created_at)}
            </span>

            {request.school_code && (
              <span>Code: {request.school_code}</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {expanded ? "Hide details" : "View details"}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-gray-200 p-5">
          {(matchingCode || matchingName) &&
            request.status === "pending" && (
              <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">
                  Possible duplicate detected
                </p>

                {matchingCode && (
                  <p className="mt-1">
                    The school code matches an existing school:
                    {" "}
                    {matchingCode.name}.
                  </p>
                )}

                {matchingName && (
                  <p className="mt-1">
                    The school name matches an existing registry entry.
                  </p>
                )}

                <p className="mt-2">
                  Review the official registry before approving this request.
                </p>
              </div>
            )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Detail label="School name" value={request.name} />
            <Detail label="School code" value={request.school_code} />
            <Detail label="Contact person" value={request.contact_person} />
            <Detail label="Address" value={location} />
            <Detail label="Phone" value={request.phone} />
            <Detail label="Email" value={request.email} />
            <Detail
              label="Submitted by"
              value={getProfileName(request.submitted_by_profile)}
            />
            <Detail
              label="Submitter email"
              value={request.submitted_by_profile?.email}
            />
            <Detail
              label="Submitted on"
              value={formatDate(request.created_at)}
            />
          </div>

          {request.status !== "pending" && (
            <div className="mt-6 rounded-lg bg-gray-50 p-4">
              <h4 className="font-semibold text-gray-900">
                Review information
              </h4>

              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <Detail
                  label="Reviewed by"
                  value={getProfileName(request.reviewed_by_profile)}
                />
                <Detail
                  label="Reviewed on"
                  value={formatDate(request.reviewed_at)}
                />

                {request.status === "approved" && (
                  <Detail
                    label="Official school ID"
                    value={request.approved_school_id}
                  />
                )}
              </div>

              {request.status === "rejected" && (
                <div className="mt-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                    Rejection reason
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-gray-800">
                    {request.rejection_reason}
                  </p>
                </div>
              )}
            </div>
          )}

          {request.status === "pending" && (
            <div className="mt-6 border-t border-gray-200 pt-5">
              <div className="flex flex-wrap gap-3">
                <form action={approvalAction}>
                  <input
                    type="hidden"
                    name="requestId"
                    value={request.id}
                  />

                  <button
                    type="submit"
                    disabled={approvalPending || rejectionPending}
                    className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {approvalPending ? "Approving..." : "Approve request"}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => setShowRejectionForm((current) => !current)}
                  disabled={approvalPending || rejectionPending}
                  className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {showRejectionForm ? "Cancel rejection" : "Reject request"}
                </button>
              </div>

              {approvalState.message && (
                <p
                  className={`mt-3 text-sm ${
                    approvalState.success ? "text-green-700" : "text-red-700"
                  }`}
                >
                  {approvalState.message}
                </p>
              )}

              {showRejectionForm && (
                <form
                  action={rejectionAction}
                  className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4"
                >
                  <input
                    type="hidden"
                    name="requestId"
                    value={request.id}
                  />

                  <label
                    htmlFor={`rejection-${request.id}`}
                    className="block text-sm font-medium text-gray-800"
                  >
                    Reason for rejection
                  </label>

                  <textarea
                    id={`rejection-${request.id}`}
                    name="rejectionReason"
                    value={rejectionReason}
                    onChange={(event) =>
                      setRejectionReason(event.target.value)
                    }
                    maxLength={1000}
                    required
                    rows={4}
                    placeholder="Explain why this school registration request is being rejected..."
                    className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
                  />

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-gray-500">
                      {rejectionReason.length}/1000 characters
                    </span>

                    <button
                      type="submit"
                      disabled={
                        rejectionPending ||
                        approvalPending ||
                        rejectionReason.trim().length === 0
                      }
                      className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {rejectionPending ? "Rejecting..." : "Confirm rejection"}
                    </button>
                  </div>

                  {rejectionState.message && (
                    <p
                      className={`mt-3 text-sm ${
                        rejectionState.success
                          ? "text-green-700"
                          : "text-red-700"
                      }`}
                    >
                      {rejectionState.message}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function Detail({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className="mt-1 break-words text-sm text-gray-900">
        {value || "Not provided"}
      </p>
    </div>
  );
}

export default function SchoolRegistrationRequestManager({
  requests,
  schools,
}: Props) {
  const [filter, setFilter] = useState<Filter>("pending");
  const [search, setSearch] = useState("");

  const counts = useMemo(
    () => ({
      pending: requests.filter((request) => request.status === "pending").length,
      approved: requests.filter((request) => request.status === "approved").length,
      rejected: requests.filter((request) => request.status === "rejected").length,
      all: requests.length,
    }),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const term = search.trim().toLowerCase();

    return requests.filter((request) => {
      const matchesFilter =
        filter === "all" || request.status === filter;

      if (!matchesFilter) return false;
      if (!term) return true;

      const searchableText = [
        request.name,
        request.school_code,
        request.contact_person,
        request.address,
        request.city,
        request.state,
        request.phone,
        request.email,
        request.submitted_by_profile?.full_name,
        request.submitted_by_profile?.email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchableText.includes(term);
    });
  }, [requests, filter, search]);

  const filters: { value: Filter; label: string }[] = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "all", label: "All requests" },
  ];

  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-gray-900">
          School Registration Requests
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Review school registration requests submitted by staff. Approval
          creates an official school record; staff assignment remains a
          separate administrative action.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={`rounded-xl border p-4 text-left transition ${
              filter === item.value
                ? "border-gray-900 bg-gray-50"
                : "border-gray-200 bg-white hover:bg-gray-50"
            }`}
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">
              {counts[item.value]}
            </p>
          </button>
        ))}
      </div>

      <div>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search school, code, location or staff member..."
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-100"
        />
      </div>

      <div className="space-y-4">
        {filteredRequests.length > 0 ? (
          filteredRequests.map((request) => (
            <RegistrationRequestCard
              key={request.id}
              request={request}
              schools={schools}
            />
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white px-5 py-12 text-center">
            <p className="font-medium text-gray-800">
              No registration requests found
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {search
                ? "Try a different search term."
                : "There are no requests in this category yet."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

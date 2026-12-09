
"use client";

import { useState } from "react";

type SchoolRegistrationRequest = {
  id: string;
  name: string;
  school_code: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  contact_person: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_at: string | null;
  rejection_reason: string | null;
  approved_school_id: string | null;
  created_at: string;
  updated_at: string;
};

type Props = {
  requests: SchoolRegistrationRequest[];
};

function formatDate(value: string | null) {
  if (!value) return "Not available";

  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function StatusBadge({
  status,
}: {
  status: SchoolRegistrationRequest["status"];
}) {
  const styles = {
    pending: "bg-amber-50 text-amber-700 border-amber-200",
    approved: "bg-green-50 text-green-700 border-green-200",
    rejected: "bg-red-50 text-red-700 border-red-200",
  };

  const labels = {
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

function RequestDetails({
  request,
}: {
  request: SchoolRegistrationRequest;
}) {
  return (
    <div className="mt-4 grid gap-4 border-t border-gray-100 pt-4 text-sm sm:grid-cols-2">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
          School Code
        </p>
        <p className="mt-1 text-gray-800">
          {request.school_code || "Not provided"}
        </p>
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
          Contact Person
        </p>
        <p className="mt-1 text-gray-800">
          {request.contact_person || "Not provided"}
        </p>
      </div>

      <div className="sm:col-span-2">
        <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
          Address
        </p>
        <p className="mt-1 text-gray-800">
          {[
            request.address,
            request.city,
            request.state,
          ]
            .filter(Boolean)
            .join(", ") || "Not provided"}
        </p>
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
          Phone
        </p>
        <p className="mt-1 text-gray-800">
          {request.phone || "Not provided"}
        </p>
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
          Email
        </p>
        <p className="mt-1 break-all text-gray-800">
          {request.email || "Not provided"}
        </p>
      </div>

      {request.status === "approved" && (
        <div className="sm:col-span-2 rounded-lg border border-green-100 bg-green-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-green-700">
            Official School Reference
          </p>
          <p className="mt-1 break-all font-mono text-sm text-green-800">
            {request.approved_school_id}
          </p>
          <p className="mt-2 text-xs text-green-700">
            Your registration request has been approved and the school
            has been added to the official MEBP school registry.
          </p>
        </div>
      )}

      {request.status === "rejected" && (
        <div className="sm:col-span-2 rounded-lg border border-red-100 bg-red-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
            Admin&apos;s Rejection Reason
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-red-800">
            {request.rejection_reason}
          </p>
        </div>
      )}

      {request.reviewed_at && (
        <div className="sm:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
            Reviewed On
          </p>
          <p className="mt-1 text-gray-800">
            {formatDate(request.reviewed_at)}
          </p>
        </div>
      )}
    </div>
  );
}

export default function SchoolRegistrationRequestHistory({
  requests,
}: Props) {
  const [expandedRequests, setExpandedRequests] = useState<string[]>([]);

  function toggleRequest(id: string) {
    setExpandedRequests((current) =>
      current.includes(id)
        ? current.filter((requestId) => requestId !== id)
        : [...current, id]
    );
  }

  const pendingCount = requests.filter(
    (request) => request.status === "pending"
  ).length;

  const approvedCount = requests.filter(
    (request) => request.status === "approved"
  ).length;

  const rejectedCount = requests.filter(
    (request) => request.status === "rejected"
  ).length;

  return (
    <section className="mt-8 rounded-xl border border-gray-200 bg-white">
      <div className="border-b border-gray-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              My School Registration Requests
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Track the status of schools you have submitted for registration.
            </p>
          </div>

          <span className="text-sm text-gray-500">
            {requests.length}{" "}
            {requests.length === 1 ? "request" : "requests"}
          </span>
        </div>

        {requests.length > 0 && (
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-amber-50 p-3">
              <p className="text-xs font-medium text-amber-700">
                Pending
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-800">
                {pendingCount}
              </p>
            </div>

            <div className="rounded-lg bg-green-50 p-3">
              <p className="text-xs font-medium text-green-700">
                Approved
              </p>
              <p className="mt-1 text-2xl font-bold text-green-800">
                {approvedCount}
              </p>
            </div>

            <div className="rounded-lg bg-red-50 p-3">
              <p className="text-xs font-medium text-red-700">
                Rejected
              </p>
              <p className="mt-1 text-2xl font-bold text-red-800">
                {rejectedCount}
              </p>
            </div>
          </div>
        )}
      </div>

      {requests.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <h3 className="font-medium text-gray-900">
            No registration requests yet
          </h3>
          <p className="mt-2 text-sm text-gray-500">
            Schools you submit for registration will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">
                    School
                  </th>
                  <th className="px-5 py-4 font-semibold">
                    Submitted
                  </th>
                  <th className="px-5 py-4 font-semibold">
                    Status
                  </th>
                  <th className="px-5 py-4 text-right font-semibold">
                    Details
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {requests.map((request) => {
                  const isExpanded = expandedRequests.includes(
                    request.id
                  );

                  return (
                    <tr key={request.id} className="align-top">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-gray-900">
                          {request.name}
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {request.school_code || "No school code"}
                        </p>

                        {isExpanded && (
                          <div className="max-w-xl">
                            <RequestDetails request={request} />
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                        {formatDate(request.created_at)}
                      </td>

                      <td className="px-5 py-4">
                        <StatusBadge status={request.status} />
                      </td>

                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => toggleRequest(request.id)}
                          aria-expanded={isExpanded}
                          className="text-sm font-medium text-gray-700 underline underline-offset-4 hover:text-green-700"
                        >
                          {isExpanded ? "Hide" : "View"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 p-4 md:hidden">
            {requests.map((request) => {
              const isExpanded = expandedRequests.includes(
                request.id
              );

              return (
                <article
                  key={request.id}
                  className="rounded-lg border border-gray-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-semibold text-gray-900">
                        {request.name}
                      </h3>
                      <p className="mt-1 text-xs text-gray-500">
                        {request.school_code || "No school code"}
                      </p>
                    </div>

                    <StatusBadge status={request.status} />
                  </div>

                  <p className="mt-3 text-xs text-gray-500">
                    Submitted: {formatDate(request.created_at)}
                  </p>

                  {isExpanded && (
                    <RequestDetails request={request} />
                  )}

                  <button
                    type="button"
                    onClick={() => toggleRequest(request.id)}
                    aria-expanded={isExpanded}
                    className="mt-4 text-sm font-medium text-gray-700 underline underline-offset-4 hover:text-green-700"
                  >
                    {isExpanded ? "Hide details" : "View details"}
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

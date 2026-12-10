
"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  updateSchool,
  type SchoolActionState,
} from "./actions";
import SchoolStatusControl from "./SchoolStatusControl";

type School = {
  id: string;
  name: string;
  school_code: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  contact_person: string | null;
  is_active: boolean;
};

type SchoolEditFormProps = {
  school: School;
};

const initialState: SchoolActionState = {
  success: false,
  message: "",
};

export default function SchoolEditForm({
  school,
}: SchoolEditFormProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  const [state, formAction, pending] = useActionState(
    updateSchool,
    initialState
  );

  useEffect(() => {
    if (state.success) {
      setIsOpen(false);
      router.refresh();
    }
  }, [state, router]);

  return (
    <>
      <tr>
        <td className="px-5 py-4 font-medium text-gray-900">
          {school.name}
        </td>

        <td className="px-5 py-4 text-gray-600">
          {school.school_code ?? "Not assigned"}
        </td>

        <td className="px-5 py-4 text-gray-600">
          {[school.city, school.state]
            .filter(Boolean)
            .join(", ") || "Not provided"}
        </td>

        <td className="px-5 py-4 text-gray-600">
          {school.phone ?? school.email ?? "Not provided"}
        </td>

        <td className="px-5 py-4">
          {school.is_active ? (
            <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
              Active
            </span>
          ) : (
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
              Inactive
            </span>
          )}
        </td>

        <td className="px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsOpen((current) => !current)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
            >
              {isOpen ? "Close" : "Edit School"}
            </button>

            <SchoolStatusControl
              schoolId={school.id}
              schoolName={school.name}
              isActive={school.is_active}
            />
          </div>

          {state.success && (
            <p
              role="status"
              className="mt-2 text-xs font-medium text-green-700"
            >
              {state.message}
            </p>
          )}
        </td>
      </tr>

      {isOpen && (
        <tr>
          <td
            colSpan={6}
            className="border-t border-gray-100 bg-gray-50 px-5 py-6"
          >
            <form
              action={formAction}
              className="mx-auto max-w-5xl space-y-5"
            >
              <input
                type="hidden"
                name="schoolId"
                value={school.id}
              />

              <div>
                <h3 className="font-semibold text-gray-900">
                  Edit School Information
                </h3>

                <p className="mt-1 text-sm text-gray-500">
                  Update the official information registered for this school.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label
                    htmlFor={`edit-school-name-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    School Name *
                  </label>

                  <input
                    id={`edit-school-name-${school.id}`}
                    name="name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={200}
                    defaultValue={school.name}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`edit-school-code-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    School Code
                  </label>

                  <input
                    id={`edit-school-code-${school.id}`}
                    name="schoolCode"
                    type="text"
                    maxLength={50}
                    defaultValue={school.school_code ?? ""}
                    placeholder="Optional school code"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`edit-contact-person-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    Contact Person
                  </label>

                  <input
                    id={`edit-contact-person-${school.id}`}
                    name="contactPerson"
                    type="text"
                    maxLength={150}
                    defaultValue={school.contact_person ?? ""}
                    placeholder="Principal or contact person's name"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor={`edit-school-address-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    School Address
                  </label>

                  <textarea
                    id={`edit-school-address-${school.id}`}
                    name="address"
                    rows={3}
                    maxLength={500}
                    defaultValue={school.address ?? ""}
                    placeholder="Enter the school's physical address"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`edit-school-city-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    City
                  </label>

                  <input
                    id={`edit-school-city-${school.id}`}
                    name="city"
                    type="text"
                    maxLength={100}
                    defaultValue={school.city ?? ""}
                    placeholder="Enter city"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`edit-school-state-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    State
                  </label>

                  <input
                    id={`edit-school-state-${school.id}`}
                    name="state"
                    type="text"
                    maxLength={100}
                    defaultValue={school.state ?? ""}
                    placeholder="Enter state"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`edit-school-phone-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    Phone Number
                  </label>

                  <input
                    id={`edit-school-phone-${school.id}`}
                    name="phone"
                    type="tel"
                    maxLength={30}
                    defaultValue={school.phone ?? ""}
                    placeholder="Enter contact phone number"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`edit-school-email-${school.id}`}
                    className="mb-1.5 block text-sm font-medium text-gray-700"
                  >
                    Email Address
                  </label>

                  <input
                    id={`edit-school-email-${school.id}`}
                    name="email"
                    type="email"
                    maxLength={254}
                    defaultValue={school.email ?? ""}
                    placeholder="school@example.com"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-gray-500"
                  />
                </div>
              </div>

              {!state.success && state.message && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {state.message}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-3 border-t border-gray-200 pt-5">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={pending}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pending ? "Saving Changes..." : "Save Changes"}
                </button>
              </div>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}

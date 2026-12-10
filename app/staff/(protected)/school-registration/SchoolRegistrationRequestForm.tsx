
"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  submitSchoolRegistrationRequest,
  type SchoolRequestActionState,
} from "./actions";

const initialState: SchoolRequestActionState = {
  success: false,
  message: "",
};

export default function SchoolRegistrationRequestForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const [state, formAction, pending] = useActionState(
    submitSchoolRegistrationRequest,
    initialState
  );

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      setIsOpen(false);
      router.refresh();
    }
  }, [state, router]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="font-semibold text-gray-900">
            School Registration Request
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Submit a school for Admin review and approval.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((current) => !current)}
          className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-gray-700"
        >
          {isOpen ? "Close Form" : "+ New Request"}
        </button>
      </div>

      {state.success && (
        <div
          role="status"
          className="border-t border-gray-200 bg-green-50 px-5 py-3 text-sm text-green-700"
        >
          <p className="font-medium">{state.message}</p>
          {state.requestId && (
            <p className="mt-1 text-xs">
              Request reference: {state.requestId}
            </p>
          )}
        </div>
      )}

      {isOpen && (
        <form
          ref={formRef}
          action={formAction}
          className="space-y-6 border-t border-gray-200 p-5"
        >
          <div>
            <h3 className="font-semibold text-gray-900">
              School Information
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Fields marked with * are required.
            </p>
          </div>

          <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
            Submitting this form sends a registration request to the
            Admin team. The school will only enter the official MEBP
            registry after Admin approval.
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="md:col-span-2">
              <label
                htmlFor="request-school-name"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                School Name *
              </label>
              <input
                id="request-school-name"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={200}
                placeholder="Enter the official school name"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="request-school-code"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                School Code
              </label>
              <input
                id="request-school-code"
                name="schoolCode"
                type="text"
                maxLength={50}
                placeholder="Optional school code"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="request-contact-person"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                Contact Person
              </label>
              <input
                id="request-contact-person"
                name="contactPerson"
                type="text"
                maxLength={150}
                placeholder="Principal or contact person's name"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="request-school-address"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                School Address
              </label>
              <textarea
                id="request-school-address"
                name="address"
                rows={3}
                maxLength={500}
                placeholder="Enter the school's physical address"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="request-school-city"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                City
              </label>
              <input
                id="request-school-city"
                name="city"
                type="text"
                maxLength={100}
                placeholder="Enter city"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="request-school-state"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                State
              </label>
              <input
                id="request-school-state"
                name="state"
                type="text"
                maxLength={100}
                placeholder="Enter state"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="request-school-phone"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                Phone Number
              </label>
              <input
                id="request-school-phone"
                name="phone"
                type="tel"
                maxLength={30}
                placeholder="Enter contact phone number"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
              />
            </div>

            <div>
              <label
                htmlFor="request-school-email"
                className="mb-1.5 block text-sm font-medium text-gray-700"
              >
                Email Address
              </label>
              <input
                id="request-school-email"
                name="email"
                type="email"
                maxLength={254}
                placeholder="school@example.com"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-500"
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

          <div className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-5">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              disabled={pending}
              className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Submitting..." : "Submit Registration Request"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

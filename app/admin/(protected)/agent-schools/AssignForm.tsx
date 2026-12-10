"use client";

import { useActionState } from "react";
import { assignAgentToSchool, type AgentSchoolState } from "./actions";

const initial: AgentSchoolState = { success: false, message: "" };
const field =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base outline-none focus:border-green-600 sm:py-2 sm:text-sm";

export default function AssignForm({
  agents,
  schools,
}: {
  agents: { id: string; full_name: string | null; email: string | null }[];
  schools: { id: string; name: string; city: string | null }[];
}) {
  const [state, action, pending] = useActionState(assignAgentToSchool, initial);

  return (
    <form action={action} className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Agent</span>
          <select name="agentId" required defaultValue="" className={field}>
            <option value="" disabled>Choose an agent</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.full_name || a.email}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">School</span>
          <select name="schoolId" required defaultValue="" className={field}>
            <option value="" disabled>Choose a school</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.city ? ` (${s.city})` : ""}</option>
            ))}
          </select>
        </label>
      </div>
      {state.message && (
        <p role="alert" className={`rounded-lg px-4 py-3 text-sm ${state.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending}
        className="w-full rounded-lg bg-green-700 px-5 py-3 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60 sm:w-auto">
        {pending ? "Assigning..." : "Assign agent"}
      </button>
    </form>
  );
}

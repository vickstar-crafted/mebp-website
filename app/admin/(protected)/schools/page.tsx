
import PageHeader from "@/components/ui/PageHeader";
import { getSchools } from "@/lib/services/schools";
import {
  getSchoolAssignmentData,
  getSchoolAssignmentHistory,
} from "@/lib/services/school-assignments";
import { getSchoolRegistrationRequests } from "@/lib/services/admin-school-registration-requests";

import SchoolRegistrationForm from "./SchoolRegistrationForm";
import SchoolRegistrationRequestManager from "./SchoolRegistrationRequestManager";
import SchoolEditForm from "./SchoolEditForm";
import SchoolAssignmentManager from "./SchoolAssignmentManager";
import SchoolAssignmentHistory from "./SchoolAssignmentHistory";

export default async function AdminSchoolsPage() {
  const [
    schools,
    assignmentData,
    assignmentHistoryData,
    registrationRequests,
  ] = await Promise.all([
    getSchools(),
    getSchoolAssignmentData(),
    getSchoolAssignmentHistory(),
    getSchoolRegistrationRequests(),
  ]);

  const activeSchools = schools.filter(
    (school) => school.is_active
  ).length;

  const inactiveSchools = schools.length - activeSchools;

  return (
    <div className="space-y-8">
      <PageHeader
        title="School Registry"
        description="Manage officially registered MEBP schools and their information."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Total Schools</p>
          <p className="mt-2 text-2xl font-semibold">
            {schools.length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Active Schools</p>
          <p className="mt-2 text-2xl font-semibold">
            {activeSchools}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Inactive Schools</p>
          <p className="mt-2 text-2xl font-semibold">
            {inactiveSchools}
          </p>
        </div>
      </div>

      <SchoolRegistrationForm />

      <SchoolRegistrationRequestManager
        requests={registrationRequests}
        schools={schools}
      />

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="font-semibold">Registered Schools</h2>

          <p className="mt-1 text-sm text-gray-500">
            Official schools registered with Model Educational Book Publishers Limited.
          </p>
        </div>

        {schools.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <h3 className="font-semibold text-gray-900">
              No schools registered yet
            </h3>

            <p className="mt-2 text-sm text-gray-500">
              Registered schools will appear here when they are added to the official school registry.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-5 py-3 font-medium">School Name</th>
                  <th className="px-5 py-3 font-medium">School Code</th>
                  <th className="px-5 py-3 font-medium">Location</th>
                  <th className="px-5 py-3 font-medium">Contact</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {schools.map((school) => (
                  <SchoolEditForm
                    key={school.id}
                    school={school}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SchoolAssignmentManager
        schools={schools}
        assignments={assignmentData.assignments}
        eligibleStaff={assignmentData.eligibleStaff}
        assignedProfiles={assignmentData.assignedProfiles}
      />

      <SchoolAssignmentHistory
        schools={schools}
        history={assignmentHistoryData.history}
        historyProfiles={assignmentHistoryData.historyProfiles}
      />
    </div>
  );
}

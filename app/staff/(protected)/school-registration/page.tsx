
import { requireStaff } from "@/lib/portal-auth";
import { getMySchoolRegistrationRequests } from "@/lib/services/school-registration-requests";
import SchoolRegistrationRequestForm from "./SchoolRegistrationRequestForm";
import SchoolRegistrationRequestHistory from "./SchoolRegistrationRequestHistory";

export default async function StaffSchoolRegistrationPage() {
  await requireStaff();

  const requests = await getMySchoolRegistrationRequests();

  return (
    <section>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">
          School Registration
        </h1>

        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Submit new schools for registration and track the progress
          of your submissions. All requests are reviewed by the
          MEBP Admin team before schools enter the official registry.
        </p>
      </div>

      <SchoolRegistrationRequestForm />

      <SchoolRegistrationRequestHistory requests={requests} />
    </section>
  );
}

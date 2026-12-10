import Card from "@/components/ui/Card";

type School = {
  id: string;
  name: string;
  school_code: string | null;
  city: string | null;
  state: string | null;
  contact_person: string | null;
  phone: string | null;
};

type SchoolListProps = {
  schools: School[];
  emptyMessage: string;
};

export default function SchoolList({ schools, emptyMessage }: SchoolListProps) {
  if (schools.length === 0) {
    return (
      <Card>
        <p className="py-6 text-center text-sm text-gray-500">
          {emptyMessage}
        </p>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {schools.map((school) => {
        const location = [school.city, school.state].filter(Boolean).join(", ");

        return (
          <Card key={school.id} className="p-5">
            <h4 className="font-semibold text-gray-900">{school.name}</h4>

            {school.school_code && (
              <p className="mt-1 text-xs text-gray-400">
                Code: {school.school_code}
              </p>
            )}

            <dl className="mt-3 space-y-1 text-sm text-gray-600">
              {location && <div>{location}</div>}
              {school.contact_person && (
                <div>Contact: {school.contact_person}</div>
              )}
              {school.phone && <div>{school.phone}</div>}
            </dl>
          </Card>
        );
      })}
    </div>
  );
}

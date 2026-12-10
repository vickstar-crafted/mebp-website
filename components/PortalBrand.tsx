import Image from "next/image";
import Link from "next/link";

type PortalBrandProps = {
  /** Where the logo links to, normally the portal's home page. */
  href: string;
  /** Portal name shown under the logo, for example "Staff Portal". */
  label: string;
  /** Larger logo for the admin sidebar. */
  large?: boolean;
};

/** Company logo and portal name, matching the public website header. */
export default function PortalBrand({
  href,
  label,
  large = false,
}: PortalBrandProps) {
  return (
    <div className="min-w-0">
      <Link
        href={href}
        className="inline-flex max-w-full items-center"
        aria-label="Model Educational Book Publishers Limited home"
      >
        <Image
          src="/mebp-logo wide.jpeg"
          alt="Model Educational Book Publishers Limited"
          width={300}
          height={66}
          priority
          className={
            large
              ? "h-auto w-full max-w-[13.5rem] object-contain"
              : "h-10 w-auto max-w-full object-contain sm:h-12"
          }
        />
      </Link>

      <h1 className="mt-1.5 text-xs font-semibold uppercase tracking-wider text-green-700">
        {label}
      </h1>
    </div>
  );
}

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

/**
 * Company logo and portal name, matching the public website header.
 *
 * The logo box has a fixed width on purpose. Safari on iPad and iPhone
 * collapses an image with `width:auto; max-width:100%` to nothing when its
 * parent is sized by its own content, which is how these headers are built.
 */
export default function PortalBrand({
  href,
  label,
  large = false,
}: PortalBrandProps) {
  return (
    <div className="min-w-0">
      <Link
        href={href}
        className={`block shrink-0 ${
          large ? "w-[13.5rem]" : "w-[9.5rem] sm:w-[11rem] md:w-[12rem]"
        }`}
        aria-label="Model Educational Book Publishers Limited home"
      >
        <Image
          src="/mebp-logo wide.jpeg"
          alt="Model Educational Book Publishers Limited"
          width={300}
          height={66}
          priority
          sizes="(min-width: 768px) 192px, 152px"
          className="block h-auto w-full"
        />
      </Link>

      <p className="mt-1.5 text-xs font-semibold uppercase tracking-wider text-green-700">
        {label}
      </p>
    </div>
  );
}

import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import StatusGuide from "@/components/ui/StatusGuide";

export const metadata = { title: "How do I...?" };

type Guide = {
  question: string;
  steps: string[];
  link?: { href: string; label: string };
};

const GUIDES: Guide[] = [
  {
    question: "How do I deal with a new customer order?",
    steps: [
      "Open Customer Orders from the menu. New orders show the status Pending.",
      "Click the order's reference (the green code at the start of the row).",
      "Read the books and the customer's details. The customer's phone number is there if you need to call them.",
      "When you start working on it, change the status to Processing. When everything has been supplied, change it to Completed.",
    ],
    link: { href: "/admin/orders", label: "Go to Customer Orders" },
  },
  {
    question: "How do I give a customer a receipt?",
    steps: [
      "Open the order (from Customer Orders, or Staff & Agent Orders).",
      "Scroll to the section called Receipts and payments.",
      "Start a new receipt. Type in how many copies of each book you are supplying (Qty supplied). The price and any discount fill in for you.",
      "If you change a price or a discount, you must write a reason. This is kept as a record.",
      "Click Save draft if you want to finish later. Click Issue receipt when it is right.",
      "Once a receipt is issued it cannot be changed. If you made a mistake, use Void this receipt and make a new one.",
      "Open the issued receipt and click Print / Save as PDF to print it or keep it as a PDF.",
    ],
  },
  {
    question: "How do I record a payment (cash, POS or bank transfer)?",
    steps: [
      "Open the order and find its issued receipt under Receipts and payments.",
      "Choose how the customer paid: Cash, POS, Bank transfer or Other.",
      "Type the amount. For POS and bank transfer, also type the reference from the slip or the transfer alert.",
      "Click Record payment. The balance still owed updates straight away.",
      "A payment cannot be deleted. If you typed it wrongly, click Reverse next to it and record the correct one.",
    ],
  },
  {
    question: "How do I change a book's price?",
    steps: [
      "Open Books from the menu.",
      "Find the book (type part of its name in the search box).",
      "Change the price in the Standard Price column. You will be asked for a short reason.",
      "Save. Every price change is kept, and you can see it with View History.",
    ],
    link: { href: "/admin/books", label: "Go to Books" },
  },
  {
    question: "How do I mark a book as out of stock?",
    steps: [
      "Open Books from the menu and find the book (type part of its name in the search box).",
      "Click Mark out next to it. Customers, staff and agents will then see it as out of stock.",
      "When you have copies again, click Restore on the same book.",
    ],
    link: { href: "/admin/books", label: "Go to Books" },
  },
  {
    question: "How do I count my stock?",
    steps: [
      "Open Books, find the book and click Edit / Stock.",
      "Type the number of copies you counted and click Save count.",
      "Later, if the number changes for a reason (a damaged copy, a delivery), use Adjust and write the reason.",
      "Every count and change is recorded with who made it and when.",
    ],
    link: { href: "/admin/books", label: "Go to Books" },
  },
  {
    question: "How do I add a new book?",
    steps: [
      "Open Books and click + Add book.",
      "Type the title, choose the category and add the cover picture.",
      "Click Add book to save it. You can set its price and stock count afterwards.",
    ],
    link: { href: "/admin/books", label: "Go to Books" },
  },
  {
    question: "How do I invite a new staff member or agent?",
    steps: [
      "Open Staff & Agents from the menu.",
      "Type their name and email address and choose Staff Member or Agent.",
      "Click Send Invitation. They get an email with a link to set their own password.",
      "Until they accept, they cannot log in. You can see who has accepted on the same page.",
    ],
    link: { href: "/admin/users", label: "Go to Staff & Agents" },
  },
  {
    question: "A staff member sent a new school for approval. What do I do?",
    steps: [
      "Open Schools from the menu. A green number beside it means requests are waiting.",
      "Read the school's details in the request.",
      "Approve it to add the school, or reject it and write the reason. The staff member will see your reason.",
    ],
    link: { href: "/admin/schools", label: "Go to Schools" },
  },
  {
    question: "How do I change the discount for staff or agents?",
    steps: [
      "Open Discounts from the menu.",
      "Change the standard percentage for staff or for agents and save.",
      "To give one person a different rate, add a special rate for them. Staff and agents never see any discounts.",
    ],
    link: { href: "/admin/discounts", label: "Go to Discounts" },
  },
  {
    question: "How do I see how much money is owed or received?",
    steps: [
      "Open Reports from the menu.",
      "Choose the dates and how to group them: by day, month or year.",
      "You will see money received, money still owed and discounts given. Use the download button to save the figures as a spreadsheet.",
    ],
    link: { href: "/admin/reports", label: "Go to Reports" },
  },
  {
    question: "How do I find out who changed something?",
    steps: [
      "Open Activity History from the menu.",
      "Look down the list, or search for a name, a book or a date. Each line says who did what and when.",
      "Nobody, including you, can edit or delete this history.",
    ],
    link: { href: "/admin/audit", label: "Go to Activity History" },
  },
  {
    question: "The writing is too small or too big. What can I do?",
    steps: [
      "Look at the bottom of the menu for Text size.",
      "Click the small A, the medium A or the big A. The whole page changes size and your choice is remembered.",
      "On a phone, tap the Menu button at the top first.",
    ],
  },
];

export default function AdminHelpPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="How do I...?"
        description="Step-by-step help for the jobs you do most. Tap a question to open it."
      />

      <StatusGuide />

      <div className="space-y-3">
        {GUIDES.map((guide) => (
          <details
            key={guide.question}
            className="group rounded-xl border border-gray-200 bg-white px-4 py-3 open:shadow-sm"
          >
            <summary className="cursor-pointer text-lg font-semibold text-gray-900">
              {guide.question}
            </summary>

            <ol className="mt-3 list-decimal space-y-2 pl-6 text-base text-gray-700">
              {guide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>

            {guide.link && (
              <Link
                href={guide.link.href}
                className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-green-600 px-4 text-base font-semibold text-white hover:bg-green-700"
              >
                {guide.link.label} →
              </Link>
            )}
          </details>
        ))}
      </div>

      <p className="mt-8 text-sm text-gray-600">
        Still stuck? Contact the person who set up this website for you.
      </p>
    </div>
  );
}

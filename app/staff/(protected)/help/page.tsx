import GuideList, { type Guide } from "@/components/ui/GuideList";
import StatusGuide from "@/components/ui/StatusGuide";
import { requireStaff } from "@/lib/portal-auth";

export const metadata = { title: "Help" };

const GUIDES: Guide[] = [
  {
    question: "Where is my receipt for a finished order?",
    steps: [
      "A receipt is ready when the order says Completed. That means all the books were delivered and the payment is fully covered.",
      "Open My Orders and tap the finished order.",
      "Tap the green View final receipt button.",
      "To print it or save it as a PDF, tap Print / Save as PDF.",
      "The receipt shows the books, the prices, the total and the payments. It does not show any discount.",
      "If an order is not Completed yet, there is no button. The office will finish it once everything is delivered and paid.",
    ],
  },
  {
    question: "I collected money from a school. How do I record it?",
    steps: [
      "Open My Orders and tap the order. You can only record a payment once the office has approved it.",
      "Scroll to Payments I collected.",
      "Type the amount you collected, choose Cash, Bank transfer or Cheque, and type the transfer reference (from the bank alert) or the cheque number if it asks. Cash needs no reference.",
      "Tap Check this payment. Read the amount and the way it was paid, then tap Yes, save this payment.",
      "The office checks it and confirms it. Until then it says Waiting for the office. If they do not accept it, you will see why, and you can record it again.",
      "You cannot change a payment after saving it, so check the amount carefully.",
    ],
  },
  {
    question: "Why does my order say Waiting for approval?",
    steps: [
      "The office looks at every order before it goes ahead. Until they approve it, it says Waiting for approval.",
      "If they do not approve it, the order is cancelled and you will see the reason on the order.",
    ],
  },
  {
    question: "How do I place an order for a school or customer?",
    steps: [
      "Tap New Order. It is the green button on the Home page, and it is always in the menu.",
      "Step 1: Type the name of the school or customer. Add their phone number and where the books are going if you have them.",
      "Step 2: Find each book. Type part of its title or its category in the search box, then tap Add next to the book.",
      "Step 3: Use the − and + buttons to set how many copies of each book. Tap Remove if you added a book by mistake.",
      "Check the list. When it is right, tap Send Order to the Office.",
    ],
    link: { href: "/staff/orders/new", label: "Place a new order" },
  },
  {
    question: "Why can't I see any prices?",
    steps: [
      "Prices and discounts are handled by the office, so you will not see them anywhere. You only choose the books and how many copies.",
      "The office prepares the receipt and records the payment.",
    ],
  },
  {
    question: "How do I check on an order I sent?",
    steps: [
      "Tap My Orders in the menu.",
      "Tap the order you want to open. You will see the books, the copies and its status.",
      "The status tells you how far along it is. The box at the top of My Orders explains each one.",
    ],
    link: { href: "/staff/orders", label: "Look at my orders" },
  },
  {
    question: "I made a mistake on an order I already sent. What now?",
    steps: [
      "You cannot change an order after it is sent.",
      "Tell the office what is wrong and give them the order reference (the code at the top of the order).",
      "They can cancel the wrong order. Then you place a new, correct one.",
    ],
  },
  {
    question: "How do I add a new school?",
    steps: [
      "Tap Add School in the menu.",
      "Fill in the school's details and send the request.",
      "The office checks it. When it is approved, the school appears under My Schools on your Home page.",
      "If the office says no, you will see their reason on your Home page.",
    ],
    link: { href: "/staff/school-registration", label: "Add a school" },
  },
  {
    question: "I forgot my password. What do I do?",
    steps: [
      "Go to the sign-in page and tap the Forgot password link.",
      "Type your email address. You will get an email with a link to choose a new password.",
      "Your new password must be at least 12 characters long.",
    ],
  },
  {
    question: "The writing is too small or too big. What can I do?",
    steps: [
      "Look near the top of any page for Text size, with three buttons marked A.",
      "Tap the small A, the medium A or the big A. The page changes size straight away, and your choice is remembered.",
    ],
  },
];

export default async function StaffHelpPage() {
  await requireStaff();

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-bold sm:text-3xl">Help</h1>
      <p className="mb-6 mt-2 text-base text-gray-600">
        Step-by-step help for the jobs you do most. Tap a question to open it.
      </p>

      <StatusGuide variant="team" />

      <GuideList guides={GUIDES} />

      <p className="mt-8 text-sm text-gray-600">
        Still stuck? Contact the MEBP office.
      </p>
    </div>
  );
}

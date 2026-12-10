import GuideList, { type Guide } from "@/components/ui/GuideList";
import PageHeader from "@/components/ui/PageHeader";
import StatusGuide from "@/components/ui/StatusGuide";

export const metadata = { title: "How do I...?" };

const GUIDES: Guide[] = [
  {
    question: "A staff member or agent sent an order. How do I approve it?",
    steps: [
      "Open Staff & Agent Orders. Orders waiting for you say Needs your approval.",
      "Open the order and check the books and the number of copies.",
      "Click Approve this order. Now you can prepare a receipt, and the staff member can record payments for it.",
      "If something is wrong, click Do not approve this order and type the reason. The order is cancelled and the staff member sees your reason.",
      "You can only reject an order before it is approved.",
    ],
    link: { href: "/admin/sales-orders", label: "Go to Staff & Agent Orders" },
  },
  {
    question: "Staff recorded money they collected. How do I confirm it?",
    steps: [
      "Open Payments to Confirm in the menu. The green number shows how many are waiting.",
      "Check that you really received the money (in your hand or in the bank). For a cheque, wait until it has cleared.",
      "Choose which receipt the money is for, then click Yes, I received this money. It becomes a real payment on that receipt.",
      "If it is wrong or you did not receive it, click Do not accept this payment and type why. The staff member sees your reason and can record it again.",
      "Agents do not record payments. When an agent pays you in person, record it yourself on the receipt.",
    ],
    link: { href: "/admin/collections", label: "Go to Payments to Confirm" },
  },
  {
    question: "When does an order become Completed?",
    steps: [
      "An order is Completed only when all the books have been supplied AND the receipts are paid in full.",
      "If everything is supplied but some money is still owed, the order stays on Processing.",
      "If a payment is reversed, a Completed order goes back to Processing.",
      "Who Owes Us shows every balance still unpaid.",
    ],
    link: { href: "/admin/debtors", label: "See who owes us" },
  },
  {
    question: "How do I see who owes us money, and set a due date?",
    steps: [
      "Open Who Owes Us in the menu. It lists every school and customer with an unpaid balance, biggest first.",
      "To note when they promised to pay, open the receipt and use Payment due date. This is optional.",
      "A balance is marked late once its due date has passed.",
    ],
    link: { href: "/admin/debtors", label: "Go to Who Owes Us" },
  },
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
    question: "How do I record a payment (cash, POS, bank transfer or cheque)?",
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

      <GuideList guides={GUIDES} />

      <p className="mt-8 text-sm text-gray-600">
        Still stuck? Contact the person who set up this website for you.
      </p>
    </div>
  );
}

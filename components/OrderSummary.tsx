"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import WhatsAppCheckout from "@/components/WhatsAppCheckout";
import CustomerForm from "@/components/CustomerForm";
import ClearCartModal from "@/components/ClearCartModal";

type OrderSummaryProps = {
  totalBooks: number;
  totalCopies: number;
  onClearCart: () => void;
};

export default function OrderSummary({
  totalBooks,
  totalCopies,
  onClearCart,
}: OrderSummaryProps) {
  const [showClearModal, setShowClearModal] =
    useState(false);

  function handleClearCart() {
    onClearCart();
    setShowClearModal(false);
  }

  return (
    <>
      <div className="rounded-2xl border bg-white p-5 shadow-sm sm:p-8">
        <h2 className="mb-6 text-2xl font-bold text-gray-900">
          Order Summary
        </h2>

        <div className="mb-4 flex items-center justify-between">
          <span className="text-gray-600">
            Book Titles
          </span>

          <span className="text-xl font-bold text-gray-900">
            {totalBooks}
          </span>
        </div>

        <div className="mb-6 flex items-center justify-between">
          <span className="text-gray-600">
            Total Copies
          </span>

          <span className="text-xl font-bold text-gray-900">
            {totalCopies}
          </span>
        </div>

        <hr className="mb-6" />

        <CustomerForm />

        <div className="space-y-3">
          <WhatsAppCheckout />

          <button
            type="button"
            onClick={() => setShowClearModal(true)}
            className="
              flex
              w-full
              items-center
              justify-center
              gap-2
              rounded-xl
              py-2.5
              text-sm
              font-medium
              text-gray-500
              transition-colors
              duration-200
              hover:bg-red-50
              hover:text-red-700
            "
          >
            <Trash2 size={16} />

            <span>Clear cart</span>
          </button>
        </div>
      </div>

      <ClearCartModal
        open={showClearModal}
        onClose={() => setShowClearModal(false)}
        onConfirm={handleClearCart}
      />
    </>
  );
}
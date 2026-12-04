"use client";

import { OrdersPanel } from "@/components/mart-orders";
import { PageTitle } from "@/components/ui";

/** Orders farmers placed for this vendor's products: where to deliver, what to pack, and the steps to tick off. */
export default function VendorOrders() {
  return (
    <>
      <PageTitle title="Orders" subtitle="Pack and deliver your products, and tick each step. The farmer's phone number is here for delivery." />
      <OrdersPanel scope="vendor" />
    </>
  );
}

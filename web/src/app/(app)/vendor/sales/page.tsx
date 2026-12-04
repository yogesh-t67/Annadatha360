"use client";

import { MartDashboard } from "@/components/mart-dashboard";
import { PageTitle } from "@/components/ui";

/** The vendor's own AgriMart numbers: what sold, what is left, and which districts it sold in. */
export default function VendorSales() {
  return (
    <>
      <PageTitle title="Sales" subtitle="How your products are selling in AgriMart, what is left in stock, and where it was delivered." />
      <MartDashboard scope="vendor" />
    </>
  );
}

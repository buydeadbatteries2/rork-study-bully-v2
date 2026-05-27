import React, { forwardRef } from "react";

import { BuyBullyBucksCard, type BuyBullyBucksCardHandle } from "@/components/BuyBullyBucksCard";

/** Keeps the Bully Bucks purchase card isolated from the large Profile screen. */
export const BullyBucksSection = forwardRef<BuyBullyBucksCardHandle>(function BullyBucksSection(_, ref) {
  return <BuyBullyBucksCard ref={ref} />;
});

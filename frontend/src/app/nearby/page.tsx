import { Suspense } from "react";
import Explorer from "@/components/explorer/Explorer";

export const metadata = { title: "Nearby search — Nearby Services" };

export default function NearbyPage() {
  return (
    <Suspense>
      <Explorer mode="nearby" />
    </Suspense>
  );
}

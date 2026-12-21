import { Suspense } from "react";
import Explorer from "@/components/explorer/Explorer";

export default function Home() {
  return (
    <Suspense>
      <Explorer mode="browse" />
    </Suspense>
  );
}

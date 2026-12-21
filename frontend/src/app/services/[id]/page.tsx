import type { Metadata } from "next";
import Link from "next/link";
import DetailClient from "@/components/service/DetailClient";
import { SERVER_API } from "@/lib/serverApi";
import type { Service } from "@/lib/types";


async function getService(id: string): Promise<Service | null | "error"> {
  try {
    const resp = await fetch(`${SERVER_API}/services/${encodeURIComponent(id)}/`, { next: { revalidate: 60 } });
    if (resp.status === 404) return null;
    if (!resp.ok) return "error";
    return (await resp.json()) as Service;
  } catch {
    return "error";
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const s = await getService((await params).id);
  return { title: s && s !== "error" ? `${s.name} — Nearby Services` : "Service — Nearby Services" };
}

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const service = await getService((await params).id);
  if (service === null || service === "error") {
    return (
      <main className="min-h-dvh flex items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold">{service === null ? "This service is no longer listed" : "Couldn\u2019t load this service"}</h1>
          <p className="mt-2 text-sm text-muted">{service === null ? "It may have closed or been removed." : "Please try again in a moment."}</p>
          <Link href="/" className="mt-4 inline-block rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white">Back to map</Link>
        </div>
      </main>
    );
  }
  return <DetailClient service={service} />;
}

// Allow time for a sleeping free-tier API to wake up (Vercel Hobby allows up to 60 s).
export const maxDuration = 60;

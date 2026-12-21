"use client";
import { use } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/adminAuth";
import type { AdminService } from "@/lib/adminTypes";
import { ApiError } from "@/lib/api";
import ServiceForm from "@/components/admin/ServiceForm";
import { ErrorBox, PageHeader } from "@/components/admin/ui";

export default function EditService({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useQuery({ queryKey: ["admin", "service", id], queryFn: () => adminFetch<AdminService>(`/admin/services/${id}/`), retry: false, staleTime: 0, gcTime: 0 });
  if (q.isLoading) return <div className="skeleton h-96" />;
  if (q.error) {
    return q.error instanceof ApiError && q.error.status === 404 ? (
      <div className="text-center py-16"><p className="font-medium">Service not found.</p><Link href="/admin/services" className="text-[var(--color-accent)] text-sm">Back to services</Link></div>
    ) : <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  }
  return (<><PageHeader title="Edit service" subtitle={q.data!.name} /><ServiceForm key={q.data!.version} initial={q.data!} /></>);
}

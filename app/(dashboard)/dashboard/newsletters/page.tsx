import { Suspense } from "react";
import { NewsletterWorkspace } from "@/components/newsletters/newsletter-workspace";
export default function NewslettersPage() {
  return <Suspense fallback={<p role="status">Opening your newsletter studio…</p>}><NewsletterWorkspace /></Suspense>;
}

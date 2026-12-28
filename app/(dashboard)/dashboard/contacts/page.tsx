import { ContactManagementPage } from "@/components/pages/stitch/ContactManagementPage";

export default function ContactsPage() {
  return <ContactManagementPage customizablePipeline={process.env.PIPELINE_CUSTOMIZATION_ENABLED === "true"} />;
}

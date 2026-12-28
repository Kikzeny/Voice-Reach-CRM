"use client";
import Link from "next/link";
import { useState } from "react";
import { useContact } from "@/lib/hooks/use-contacts";
import { ContactAvatar } from "@/components/crm/contact-avatar";
import { EditContactModal } from "@/components/crm/edit-contact-modal";
import { Modal } from "@/components/crm/modal";
import { phoneToTelUri } from "@/lib/phone";

/** Presentation only: reuse the owner-checked single-contact hook and existing editor. */
export function PipelineContactDrawer({
  contactId,
  hideFinancials,
  onClose,
}: {
  contactId: string;
  hideFinancials: boolean;
  onClose: () => void;
}) {
  const { contact, loading, error, refresh } = useContact(contactId);
  const [editing, setEditing] = useState(false);
  const name = contact
    ? `${contact.first_name} ${contact.last_name ?? ""}`.trim()
    : "Relationship details";
  const tel = contact ? phoneToTelUri(contact.phone) : null;
  return (
    <>
      <Modal
        open
        onClose={() => {
          if (!editing) onClose();
        }}
        title="Relationship details"
        description="Keep your place in the Pipeline."
        className="pipeline-contact-drawer"
        size="lg"
      >
        <div data-pipeline-overlay="contact">
          {loading ? (
            <p role="status">Loading relationship…</p>
          ) : error || !contact ? (
            <div>
              <p role="alert">{error ?? "Contact unavailable."}</p>
              <button type="button" onClick={() => void refresh()}>
                Retry
              </button>
            </div>
          ) : (
            <>
              <div className="pipeline-drawer-identity">
                <ContactAvatar
                  firstName={contact.first_name}
                  lastName={contact.last_name}
                  size="md"
                  className="pipeline-drawer-avatar"
                />
                <div>
                  <h3>{name}</h3>
                  <p>{contact.lead_type ?? contact.type ?? "Relationship"}</p>
                </div>
              </div>
              <dl className="pipeline-drawer-facts">
                {contact.property_address && (
                  <div>
                    <dt>Property</dt>
                    <dd>{contact.property_address}</dd>
                  </div>
                )}
                <div>
                  <dt>Phone</dt>
                  <dd>
                    {tel ? (
                      <a href={`tel:${tel}`} title="Call using your device">
                        {contact.phone}
                      </a>
                    ) : (
                      contact.phone
                    )}
                  </dd>
                </div>
                {contact.email && (
                  <div>
                    <dt>Email</dt>
                    <dd>
                      <a
                        href={`mailto:${encodeURIComponent(contact.email)}`}
                        title="Draft email in your email app"
                      >
                        {contact.email}
                      </a>
                    </dd>
                  </div>
                )}
                {contact.source && (
                  <div>
                    <dt>Lead source</dt>
                    <dd>{contact.source}</dd>
                  </div>
                )}
                {contact.budget != null && (
                  <div>
                    <dt>Recorded budget</dt>
                    <dd>
                      {hideFinancials
                        ? "Hidden"
                        : Number.isFinite(Number(contact.budget))
                          ? new Intl.NumberFormat("en-US", {
                              style: "currency",
                              currency: "USD",
                              maximumFractionDigits: 0,
                            }).format(Number(contact.budget))
                          : "Not available"}
                    </dd>
                  </div>
                )}
                {contact.last_contacted && (
                  <div>
                    <dt>Last communication</dt>
                    <dd>
                      {new Date(contact.last_contacted).toLocaleDateString()}
                    </dd>
                  </div>
                )}
              </dl>
              <div className="pipeline-drawer-actions">
                <button type="button" onClick={() => setEditing(true)}>
                  Edit contact
                </button>
                <Link href={`/dashboard/contacts/${contact.id}`}>
                  Open notes, tasks & full workspace →
                </Link>
              </div>
              <p className="pipeline-drawer-help">
                SMS remains subject to sender registration, consent and
                activation. Editing contact details does not authorize sending.
              </p>
            </>
          )}
        </div>
      </Modal>
      <EditContactModal
        contact={contact}
        open={editing}
        onClose={() => setEditing(false)}
        onSuccess={() => {
          setEditing(false);
          void refresh();
        }}
        onDeleted={onClose}
      />
    </>
  );
}

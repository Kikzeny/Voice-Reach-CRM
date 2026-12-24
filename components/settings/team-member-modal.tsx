"use client";

import { Modal, ModalField, ModalFooterActions, modalInputClass } from "@/components/crm/modal";
import type { TeamMember } from "@/lib/settings/types";

type TeamMemberModalProps = {
  member: TeamMember | null;
  open: boolean;
  onClose: () => void;
  onUpdate: (member: TeamMember) => void;
  onRemove: (id: string) => void;
};

export function TeamMemberModal({
  member,
  open,
  onClose,
  onUpdate,
  onRemove,
}: TeamMemberModalProps) {
  if (!member) return null;

  const isOwner = member.role === "owner";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={member.name}
      description={member.email}
      icon="manage_accounts"
      size="md"
      footer={
        <ModalFooterActions
          onCancel={onClose}
          cancelLabel="Close"
          primaryLabel="Save"
          onPrimary={onClose}
        />
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-slate-text">Roster labels only. Shared-workspace invitations and sign-in permission changes are not available here.</p>
        <ModalField label="Roster role">
          <select
            className={modalInputClass}
            value={member.role}
            disabled={isOwner}
            onChange={(e) =>
              onUpdate({ ...member, role: e.target.value as TeamMember["role"] })
            }
          >
            {isOwner ? <option value="owner">Workspace owner</option> : null}
            <option value="admin">Admin</option>
            <option value="billing">Billing manager</option>
            <option value="user">User</option>
          </select>
        </ModalField>
        <ModalField label="Roster status">
          <select
            className={modalInputClass}
            value={member.status}
            disabled={isOwner}
            onChange={(e) =>
              onUpdate({ ...member, status: e.target.value as TeamMember["status"] })
            }
          >
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="inactive">Inactive</option>
          </select>
        </ModalField>
        {!isOwner ? (
          <button
            type="button"
            onClick={() => {
              if (confirm(`Remove ${member.name} from your roster?`)) {
                onRemove(member.id);
                onClose();
              }
            }}
            className="text-[13px] font-medium text-error hover:underline"
          >
            Remove from roster
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

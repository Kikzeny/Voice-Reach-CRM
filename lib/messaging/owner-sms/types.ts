export type ConsentReview = {
  id: string;
  createdAt: string;
  decision: "approve" | "reject" | "revoke";
  verified: boolean;
  method: string;
  reference: string;
  scopes: { service: boolean; marketing: boolean };
};
export type ConsentSubmission = {
  id: string;
  createdAt: string;
  phone: string;
  version: string;
  source: string;
  selected: { service: boolean; marketing: boolean };
  disclosures: { service: string; marketing: string };
  status:
    | "pending"
    | "approved"
    | "rejected"
    | "revoked"
    | "declined"
    | "superseded"
    | "unavailable";
  reviewedScopes: { service: boolean; marketing: boolean };
  history: ConsentReview[];
};

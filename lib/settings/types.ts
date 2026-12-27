import type { BrandKit } from "./brand-kit";
export type SettingsTab =
  | "profile"
  | "workspace"
  | "api"
  | "team"
  | "billing"
  | "integrations"
  | "notifications"
  | "brand";

export type UserProfileSettings = {
  fullName: string;
  phone: string;
  timezone: string;
  jobTitle: string;
  language?: string;
  avatarUrl?: string;
};

export type WorkspaceSettings = {
  name: string;
  slug: string;
  industry: string;
  defaultSenderName: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  requireConsentProof: boolean;
};

export type IntegrationConfig = {
  id: string;
  name: string;
  icon: string;
  connected: boolean;
  accountLabel?: string;
  secretHint?: string;
  lastSync?: string;
};

export type ApiKeyRecord = {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsed?: string;
};

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "billing" | "user";
  status: "active" | "pending" | "inactive";
  avatarUrl?: string;
  lastActive?: string;
};

export type BillingSettings = {
  planId: string;
  planName: string;
  monthlyPrice: number;
  /** Read from the authenticated subscriber’s Stripe subscription. */
  billingPeriod?: "monthly" | "yearly";
  billedAmount?: number;
  voiceMinutesLimit: number;
  voiceMinutesUsed: number;
  /** Set to "active" only after Stripe checkout / subscription webhook */
  subscriptionStatus?: "none" | "trialing" | "active" | "paused" | "canceled";
};

export type NotificationSettings = {
  emailDigest: boolean;
  smsAlerts: boolean;
  loginAlerts: boolean;
};

export type SecuritySettings = {
  twoFactorEnabled: boolean;
};

export type UserSettings = {
  pipelinePreferences?: import("zod").infer<typeof import("@/lib/contacts/pipeline/configuration").PipelinePreferences>;
  brandKit?: BrandKit;
  profile: UserProfileSettings;
  workspace: WorkspaceSettings;
  integrations: IntegrationConfig[];
  apiKeys: ApiKeyRecord[];
  team: TeamMember[];
  billing: BillingSettings;
  notifications: NotificationSettings;
  security: SecuritySettings;
  /** User-managed contact groups (e.g. Residential, Commercial, Investors) */
  contactCategories?: string[];
  updatedAt: string;
};

export type SettingsResponse = {
  effectiveInternalAccess?: {enabled:boolean;classification:string;version:number}|null;
  profileSync?: boolean;
  billingVerification?: {
    verified: boolean;
    status: string;
    checkedAt?: string;
  };
  settings: UserSettings;
  email: string;
  clerkImageUrl?: string;
  planUsage?: {
    contactsUsed: number;
    contactsLimit: number | null;
    smsUsed: number;
    smsIncluded: number;
    rvmUsed: number;
    rvmIncluded: number;
    emailUsed: number;
    emailIncluded: number;
    paygEstimatedCents?: number;
    paygSmsCents?: number;
    paygRvmCents?: number;
  } | null;
};

"use client";

import { WorkspaceBrandProvider } from "@/components/branding/workspace-brand-provider";
import { GrowthAccessProvider } from "@/components/growth/access";
import { AiAssistantProvider } from "@/components/ai/ai-assistant-context";
import { AiAssistantSidebar } from "@/components/ai/ai-assistant-sidebar";
import { AiFloatingButton } from "@/components/ai/ai-launcher-button";
import { UpgradePlanProvider } from "@/components/billing/upgrade-plan-provider";
import { StartTrialTracker } from "@/components/marketing/start-trial-tracker";
import { CalendarPageHero } from "@/components/calendar/calendar-page-hero";
import { DashboardLuxuryHero } from "@/components/crm/dashboard-luxury-hero";
import { DashboardPageHero } from "@/components/layout/dashboard-page-hero";
import { SetupBanner } from "@/components/layout/setup-banner";
import { DashboardHeaderProvider } from "@/components/layout/dashboard-header-provider";
import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";
import {
  DASHBOARD_HERO_SLOT,
  DASHBOARD_MAIN_COLUMN,
} from "@/lib/dashboard/layout";
import {
  getDashboardHeroForPath,
  isPropertyFinderDashboardPath,
  normalizeDashboardPath,
} from "@/lib/dashboard/page-heroes";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type DashboardShellProps = {
  children: React.ReactNode;
};

const headerConfig: Record<
  string,
  { searchPlaceholder?: string; showQuickCreate?: boolean; fullWidth?: boolean }
> = {
  "/dashboard": {
    searchPlaceholder: "Search contacts or campaigns",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/contacts": {
    searchPlaceholder: "Search contacts, tags, or phone numbers...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/campaigns": {
    searchPlaceholder: "Search campaigns, contacts, or ask MyARI...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/voice-scripts": {
    searchPlaceholder: "Search voice scripts, campaigns, or keywords...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/analytics": {
    searchPlaceholder: "Search analytics data...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/settings": {
    searchPlaceholder: "Search settings...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/activity": {
    searchPlaceholder: "Search activity logs...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/calendar": {
    searchPlaceholder: "Search calendar events...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/tasks": {
    searchPlaceholder: "Search tasks...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/partners": {
    searchPlaceholder: "Search partner workspaces...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/notes": {
    searchPlaceholder: "Search notes and strategy...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/mortgage": {
    searchPlaceholder:
      "Search contacts, properties, campaigns, or ask MyARI...",
    showQuickCreate: true,
    fullWidth: true,
  },
  "/dashboard/properties": {
    searchPlaceholder: "Search clients, properties, or campaigns...",
    showQuickCreate: true,
    fullWidth: true,
  },
};

export function DashboardShell({ children }: DashboardShellProps) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const config = headerConfig[pathname] ?? {
    searchPlaceholder: "Search...",
    showQuickCreate: true,
    fullWidth: true,
  };
  const normalizedPath = normalizeDashboardPath(pathname ?? "");
  const pageHero = getDashboardHeroForPath(normalizedPath);
  const isMortgageRoute = normalizedPath === "/dashboard/mortgage";
  const isCalendarRoute = normalizedPath === "/dashboard/calendar";
  const isCampaignLibraryRoute = normalizedPath === "/dashboard/campaigns";
  const isPropertyFinderRoute = isPropertyFinderDashboardPath(normalizedPath);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    const root = document.documentElement;
    if (isCampaignLibraryRoute) {
      root.dataset.dashboardRoute = "campaigns";
    } else if (isCalendarRoute) {
      root.dataset.dashboardRoute = "calendar";
    } else if (isMortgageRoute) {
      root.dataset.dashboardRoute = "mortgage";
    } else if (isPropertyFinderRoute) {
      root.dataset.dashboardRoute = "properties";
    } else {
      delete root.dataset.dashboardRoute;
    }
    return () => {
      delete root.dataset.dashboardRoute;
    };
  }, [
    isPropertyFinderRoute,
    isCampaignLibraryRoute,
    isCalendarRoute,
    isMortgageRoute,
  ]);

  useEffect(() => {
    document.body.style.overflow = mobileNavOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileNavOpen]);

  const mainClass = config.fullWidth
    ? "box-border block min-h-screen w-full overflow-x-hidden pt-[3.75rem] max-md:pb-4 lg:ml-64 lg:w-[calc(100%-16rem)] lg:pt-16"
    : "box-border block min-h-screen w-full overflow-x-hidden px-4 pb-12 pt-[4.5rem] max-md:pb-4 lg:ml-64 lg:w-[calc(100%-16rem)] lg:px-margin-desktop lg:pt-24";

  return (
    <WorkspaceBrandProvider>
      <UpgradePlanProvider>
        <StartTrialTracker />
        <AiAssistantProvider>
          <GrowthAccessProvider>
            <DashboardHeaderProvider
              searchPlaceholder={config.searchPlaceholder}
              showQuickCreate={config.showQuickCreate ?? true}
              onMenuClick={() => setMobileNavOpen(true)}
            >
              <div
                className={
                  normalizedPath === "/dashboard"
                    ? "dashboard-luxury min-h-screen bg-cream text-on-surface"
                    : normalizedPath === "/dashboard/contacts"
                      ? "contacts-luxury min-h-screen bg-cream text-on-surface"
                      : "min-h-screen bg-cream text-on-surface"
                }
              >
                <DashboardSidebar
                  mobileOpen={mobileNavOpen}
                  onMobileClose={() => setMobileNavOpen(false)}
                />
                <main className={`${mainClass} dashboard-main`}>
                  <SetupBanner />
                  {isPropertyFinderRoute ||
                  isCampaignLibraryRoute ||
                  [
                    "/dashboard/notes",
                    "/dashboard/tasks",
                    "/dashboard/activity",
                    "/dashboard/voice-scripts",
                    "/dashboard/settings",
                    "/dashboard/assistant",
                    "/dashboard/concierge",
                    "/dashboard/admin/concierge",
                    "/dashboard/life-legacy",
                  ].includes(normalizedPath) ? (
                    <div className={DASHBOARD_MAIN_COLUMN}>{children}</div>
                  ) : (
                    <div className={DASHBOARD_MAIN_COLUMN}>
                      <div
                        id="dashboard-hero-mount"
                        className={DASHBOARD_HERO_SLOT}
                      >
                        {normalizedPath ===
                        "/dashboard/contacts" ? null : normalizedPath ===
                          "/dashboard" ? (
                          <DashboardLuxuryHero />
                        ) : isCalendarRoute ? (
                          <CalendarPageHero />
                        ) : pageHero ? (
                          <DashboardPageHero
                            config={pageHero}
                            pathname={normalizedPath}
                          />
                        ) : null}
                      </div>
                      {children}
                    </div>
                  )}
                </main>
              </div>
              {normalizedPath !== "/dashboard" &&
              normalizedPath !== "/dashboard/contacts" &&
              normalizedPath !== "/dashboard/tasks" &&
              normalizedPath !== "/dashboard/assistant" &&
              normalizedPath !== "/dashboard/life-legacy" &&
              ![
                "/dashboard/settings",
                "/dashboard/activity",
                "/dashboard/voice-scripts",
              ].includes(normalizedPath) &&
              !isPropertyFinderRoute &&
              !isCampaignLibraryRoute ? (
                <AiFloatingButton />
              ) : null}
              {normalizedPath !== "/dashboard/life-legacy" ? <AiAssistantSidebar /> : null}
            </DashboardHeaderProvider>
          </GrowthAccessProvider>
        </AiAssistantProvider>
      </UpgradePlanProvider>
    </WorkspaceBrandProvider>
  );
}

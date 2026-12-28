import { planById } from "@/lib/billing/plans";
import { BRAND_NAME } from "@/lib/brand";
import { absoluteUrl, SITE_URL } from "@/lib/seo/site";

const SUPPORT_EMAIL = "hello@myari.io";

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: `${BRAND_NAME} CRM`,
    "@id": SITE_URL + "/#organization",
    founder: { "@type": "Person", "@id": absoluteUrl("/resources#founder"), name: "Kikzeny Cartagena", jobTitle: "Real estate agent and MyARI founder" },
    alternateName: ["MyARI Real Estate CRM", "MyARI Lead Follow-Up"],
    url: SITE_URL,
    logo: absoluteUrl("/brand/ari-logo.png"),
    email: SUPPORT_EMAIL,
    description:
      "MyARI CRM helps real estate agents organize leads, automate follow-up, and convert more opportunities into clients.",
  };
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: `${BRAND_NAME} CRM`,
    url: SITE_URL,
    description:
      "Automated lead follow-up and real estate CRM for agents and Realtors.",
    publisher: {
      "@type": "Organization",
      name: `${BRAND_NAME} CRM`,
      url: SITE_URL,
    },
  };
}

export function productPageSchema(options: { name: string; description: string; url: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: options.name,
    description: options.description,
    url: absoluteUrl(options.url),
    about: {
      "@type": "SoftwareApplication",
      "@id": SITE_URL + "/#crm",
      name: `${BRAND_NAME} CRM`,
      url: SITE_URL,
    },
  };
}

export function softwareApplicationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": SITE_URL + "/#crm",
    name: `${BRAND_NAME} CRM`,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Customer Relationship Management",
    operatingSystem: "Web",
    url: SITE_URL,
    description:
      "Real estate CRM for contact organization, pipeline tracking, tasks and follow-up campaigns. Availability varies by plan and channel.",
    offers: {
      "@type": "Offer",
      price: planById("starter")?.price,
      priceCurrency: "USD",
      description: "Standard CRM Starter monthly founding-member price in USD, subject to availability.",
      url: absoluteUrl("/pricing"),
    },
    provider: {
      "@id": SITE_URL + "/#organization",
      "@type": "Organization",
      name: `${BRAND_NAME} CRM`,
      url: SITE_URL,
    },
  };
}

export function breadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function articleSchema(options: {
  title: string;
  description: string;
  path: string;
  publishedAt: string;
  modifiedAt?: string;
  authorName?: string;
  language?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    inLanguage: options.language ?? "en",
    headline: options.title,
    description: options.description,
    url: absoluteUrl(options.path),
    datePublished: options.publishedAt,
    dateModified: options.modifiedAt ?? options.publishedAt,
    author: {
      "@type": options.authorName ? "Person" : "Organization",
      name: options.authorName ?? `${BRAND_NAME} Team`,
      ...(options.authorName ? {} : { url: SITE_URL }),
    },
    publisher: {
      "@type": "Organization",
      name: `${BRAND_NAME} CRM`,
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: absoluteUrl("/brand/ari-logo.png"),
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": absoluteUrl(options.path),
    },
  };
}

export function faqPageSchema(items: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function homepageSchema() {
  return [organizationSchema(), websiteSchema(), softwareApplicationSchema()];
}

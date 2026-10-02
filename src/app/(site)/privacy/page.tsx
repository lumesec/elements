import type { Metadata } from "next";

import { LegalPage } from "@/components/site/legal-page";
import { site } from "@/config/site";
import { ogImage } from "@/lib/seo";

const description = "What LumeSec Elements stores: anonymous, cookieless statistics, and for account holders their email address, name, optional company and session.";

export const metadata: Metadata = {
  title: "Privacy",
  description,
  alternates: { canonical: "/privacy" },
  openGraph: { type: "website", siteName: site.name, locale: "en_US", title: "Privacy", description, url: "/privacy", images: ogImage("/", site.title) },
  twitter: { card: "summary_large_image", title: "Privacy", description, images: ogImage("/", site.title) },
};

export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="Privacy" title="Privacy on Elements" updated="2026-10-02">
      <p>
        This page describes the data processed by <strong>elements.lumesec.ai</strong>. The controller is LumeSec Technologies GmbH (see the <a href="/imprint">imprint</a>),{" "}
        <a href="mailto:hello@lumesec.ai">hello@lumesec.ai</a>.
      </p>

      <h2>Browsing without an account</h2>
      <p>You can use every page and install every component without an account. We set no cookies and use no third-party analytics or advertising.</p>
      <p>To learn which components are useful, the site counts events without identifying you. For each event we store:</p>
      <ul>
        <li>the type of event (page view, copied command, registry download, page feedback, search in the gallery),</li>
        <li>the page path and, where it applies, the component or search term,</li>
        <li>the host name of the referring site, not the full address,</li>
        <li>the country, when the hosting provider supplies it,</li>
        <li>a device class (desktop, mobile, tablet) derived from the user agent, which is not stored,</li>
        <li>the time.</li>
      </ul>
      <p>
        We do not store IP addresses, user agents, cookies or any identifier that links two events to the same person. If your browser sends Do Not Track or Global Privacy Control, no events are
        sent at all. The legal basis is our legitimate interest in improving the site (Art. 6(1)(f) GDPR).
      </p>

      <h2>Page feedback</h2>
      <p>When you answer “Was this page helpful?”, we store the page, your answer and, if you write one, your note. Please do not put personal data in the note.</p>

      <h2>Accounts</h2>
      <p>If you register, we store your email address, your name and, if you enter one, your company for the account. You can change name and company on your account page.</p>
      <p>
        There is no password. To activate the account and to sign in, we email you a link that is valid for 15 minutes and works once; we store a hash of it until it is used or expires. These
        emails are sent through an email delivery provider (Resend) when one is configured, which processes your email address and the message to deliver it.
      </p>
      <p>A session cookie keeps you signed in; it is necessary for the account to work. Sessions store your browser's user agent and no IP address.</p>
      <p>If you join the Elements Pro list, we store your email address to tell you when it opens. The legal basis is the contract you enter by creating an account (Art. 6(1)(b) GDPR) and your request to join the list.</p>

      <h2>Hosting</h2>
      <p>The site is hosted by a hosting provider that processes server logs, including IP addresses, to deliver pages and to protect the service. These logs are kept for a short period and are not used by us for statistics.</p>

      <h2>Your rights</h2>
      <p>
        You have the right to access, rectification, erasure, restriction of processing, data portability and objection. Write to <a href="mailto:hello@lumesec.ai">hello@lumesec.ai</a>. You can also
        lodge a complaint with the competent data protection supervisory authority.
      </p>
      <p>
        For other LumeSec products and services, see the privacy policy at <a href="https://lumesec.ai">lumesec.ai</a>.
      </p>
    </LegalPage>
  );
}

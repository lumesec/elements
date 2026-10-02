import type { Metadata } from "next";

import { LegalPage } from "@/components/site/legal-page";
import { site } from "@/config/site";
import { ogImage } from "@/lib/seo";

const description = "Legal information about LumeSec Technologies GmbH, publisher of LumeSec Elements.";

export const metadata: Metadata = {
  title: "Imprint",
  description,
  alternates: { canonical: "/imprint" },
  openGraph: { type: "website", siteName: site.name, locale: "en_US", title: "Imprint", description, url: "/imprint", images: ogImage("/", site.title) },
  twitter: { card: "summary_large_image", title: "Imprint", description, images: ogImage("/", site.title) },
};

const ROWS: [string, React.ReactNode][] = [
  ["Company", "LumeSec Technologies GmbH"],
  ["Managing director", "Ing. Marcus Manfred Ziegler"],
  ["Address", "Rissach 10 / 12, 6092 Birgitz, Austria"],
  ["Email", <a href="mailto:hello@lumesec.ai">hello@lumesec.ai</a>],
  ["Phone", "+43 676 3780016"],
  ["Website", <a href="https://lumesec.ai">lumesec.ai</a>],
  ["Line of business", "Services in automated data processing and information technology"],
  ["Commercial register", "Landesgericht Innsbruck als Handelsgericht"],
  ["Company registration number", "FN 679364s"],
  ["VAT ID", "ATU83372967"],
  ["Trade authority", "District Authority of Innsbruck (Bezirkshauptmannschaft Innsbruck)"],
  ["Chamber", "Federal Economic Chamber (WKÖ)"],
];

export default function ImprintPage() {
  return (
    <LegalPage eyebrow="Imprint" title="Imprint" updated="2026-10-01">
      <p>Information according to § 5 ECG, § 14 UGB and § 25 MedienG.</p>
      <table>
        <tbody>
          {ROWS.map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="w-[220px] align-top">
                {k}
              </th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Liability for content and links</h2>
      <p>
        We are not responsible for third-party content linked from this site. Links to external sites are not under our control. On notification of a legal violation, the link is removed.
      </p>
      <h2>Online dispute resolution</h2>
      <p>
        The European Commission provides a platform for online dispute resolution at <a href="https://ec.europa.eu/consumers/odr/">ec.europa.eu/consumers/odr</a>. We are not obliged and not willing to take part in dispute
        resolution proceedings before a consumer arbitration board.
      </p>
      <h2>Copyright and brand</h2>
      <p>
        The components in the LumeSec Elements registry are released under the MIT license. All other content on this site is protected by copyright. The LumeSec name and logo were designed by
        LumeSec Technologies GmbH; their use requires permission.
      </p>
    </LegalPage>
  );
}

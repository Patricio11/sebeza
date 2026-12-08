import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { verifyAdmin } from "@/lib/auth/dal";
import { getTalentDirectory } from "@/db/queries/talent-directory";
import { leafletTargetUrl } from "@/lib/admin/outreach";
import { PrintActions } from "@/components/feature/PrintActions";
import { SebenzaLogo } from "@/components/ui/SebenzaLogo";
import { LEGAL_NAME, SITE_HOST, SUPPORT_EMAIL } from "@/lib/seo";
import { formatDateZA } from "@/lib/utils";

/**
 * 2026-12-09: the one-page leaflet an administrator leaves with a
 * business owner (/admin/outreach). A4, print-ready, live numbers.
 *
 * It lives in its own route group so the admin sidebar does not print,
 * but the URL stays under /admin (robots, and the admin guard below).
 *
 * Every claim on it must be true on the day it is printed: the counts
 * come from the same directory query as the public town page, and the
 * steps describe only what is switched on today.
 */

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sebenza leaflet",
  robots: { index: false, follow: false },
};

export default async function LeafletPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ town?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await verifyAdmin();

  const slug = (await searchParams).town ?? "";
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  const directory = await getTalentDirectory();
  const town = directory.towns.find((t) => t.citySlug === slug);
  if (!town) notFound();

  const target = leafletTargetUrl(town.citySlug);
  const qr = await QRCode.toString(target, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#14110d", light: "#ffffff" },
  });
  // The three most common kinds of work, only where there are enough
  // people for the number to mean something.
  const work = town.professions.filter((p) => p.count >= 3).slice(0, 3);
  const people = town.count === 1 ? "person is" : "people are";

  return (
    <main id="main" className="min-h-screen bg-[#e9e4d9] px-4 py-6 text-[#14110d] print:bg-white print:p-0">
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          .no-print, .no-print * { display: none !important; }
          html, body { background: #ffffff !important; }
          .leaflet-sheet { box-shadow: none !important; margin: 0 !important; width: 210mm !important; min-height: 297mm !important; }
        }
        .leaflet-qr svg { width: 100%; height: auto; display: block; }
      `}</style>

      <div className="mx-auto max-w-[210mm]">
        <PrintActions />
      </div>

      <article className="leaflet-sheet mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col bg-white shadow-[0_10px_40px_rgba(20,17,13,0.18)]">
        <div aria-hidden="true" className="flex h-[6px] w-full">
          <div className="flex-[3] bg-[#006b3c]" />
          <div className="flex-[2] bg-[#c98214]" />
          <div className="flex-[1] bg-[#de3831]" />
        </div>

        <div className="flex flex-1 flex-col px-[16mm] pb-[12mm] pt-[12mm]">
          <header className="flex items-center justify-between gap-6 border-b-2 border-[#14110d] pb-4">
            <SebenzaLogo width={170} />
            <span className="text-right text-[10px] uppercase tracking-[0.24em] text-[#003d1f]">
              For employers in {town.cityLabel}
            </span>
          </header>

          <h1 className="mt-9 font-display text-[44px] leading-[1.02] tracking-[-0.02em]">
            Hiring in {town.cityLabel}?
            <br />
            <span className="italic text-[#003d1f]">
              {town.count} local {people} ready to work.
            </span>
          </h1>

          <p className="mt-6 max-w-[150mm] text-[15px] leading-relaxed">
            Sebenza is a register of people in {town.cityLabel} who want work: what they can do,
            where they live and whether they are available now. You search it by skill and town,
            and invite the people who fit. No pile of CVs at the door.
          </p>

          {work.length > 0 && (
            <dl className="mt-7 grid grid-cols-3 gap-3">
              {work.map((p) => (
                <div key={p.slug} className="border-t-2 border-[#14110d] pt-2">
                  <dd className="font-display text-[34px] leading-none tabular text-[#003d1f]">
                    {p.count}
                  </dd>
                  <dt className="mt-1 text-[12px] leading-snug">{p.label}</dt>
                </div>
              ))}
            </dl>
          )}

          <div className="mt-9 grid flex-1 grid-cols-[1fr_58mm] gap-10">
            <ol className="space-y-5">
              {[
                {
                  t: "Look first",
                  b: "Scan the code. You see who is in " + town.cityLabel + " straight away, with no account.",
                },
                {
                  t: "Register your business",
                  b: "It is free and takes a few minutes. We check that the business is real before contact details unlock. That protects the job seekers.",
                },
                {
                  t: "Invite the people who fit",
                  b: "Post the role, and Sebenza lines up the people whose skills match. They choose whether to share their contact details with you.",
                },
              ].map((s, i) => (
                <li key={s.t} className="grid grid-cols-[12mm_1fr] gap-2">
                  <span className="font-display text-[28px] italic leading-none text-[#c98214] tabular">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h2 className="font-display text-[19px] leading-snug">{s.t}</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-[#3f3a33]">{s.b}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div>
              <div className="leaflet-qr border-2 border-[#14110d] p-[4mm]">
                <div
                  role="img"
                  aria-label={`QR code that opens the ${town.cityLabel} page on Sebenza`}
                  dangerouslySetInnerHTML={{ __html: qr }}
                />
              </div>
              <p className="mt-3 text-center text-[11px] uppercase tracking-[0.2em] text-[#003d1f]">
                Point your phone camera here
              </p>
              <p className="mt-1 break-all text-center text-[11px] text-[#3f3a33]">
                {SITE_HOST}/talent/in/{town.citySlug}
              </p>
            </div>
          </div>

          <div className="mt-8 border-l-4 border-[#006b3c] bg-[#f3efe7] px-5 py-4 text-[13px] leading-relaxed">
            <strong>Free to register and to search.</strong> Sebenza is not a job board and not an
            agency: we never charge job seekers, and nobody is sent to you unasked.
          </div>

          <footer className="mt-6 flex items-end justify-between gap-6 border-t border-[#c9c2b6] pt-3 text-[10.5px] leading-relaxed text-[#5a5249]">
            <span>
              Questions: {SUPPORT_EMAIL}
              <br />
              Sebenza is a product of {LEGAL_NAME}.
            </span>
            <span className="text-right">
              Figures for {town.cityLabel} as at {formatDateZA(new Date())}.
              <br />
              The live count is on the page behind the code.
            </span>
          </footer>
        </div>
      </article>
    </main>
  );
}

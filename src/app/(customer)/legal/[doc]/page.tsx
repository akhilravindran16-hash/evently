import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { legalDocs } from "@/content/legal";
import { PageHeader } from "@/components/site/page-header";
import { Notice } from "@/components/ui/states";
import { formatLongDate } from "@/lib/format";

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(legalDocs).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[doc]">): Promise<Metadata> {
  const d = legalDocs[(await params).doc];
  return d ? { title: d.title, description: d.summary } : {};
}

export default async function LegalPage({ params }: PageProps<"/legal/[doc]">) {
  const d = legalDocs[(await params).doc];
  if (!d) notFound();
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pb-10 md:px-10">
      <PageHeader title={d.title} subtitle={`Last updated ${formatLongDate(d.updated)}`} />
      <Notice tone="warning">Draft for review. This text has not yet been approved by a solicitor and will be finalised before TIVIO.ie accepts live payments.</Notice>
      <p className="text-lg text-muted">{d.summary}</p>
      {d.sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-2">
          <h2 className="text-title font-semibold">{s.heading}</h2>
          {s.body.map((p, i) => <p key={i} className="leading-relaxed text-muted">{p}</p>)}
        </section>
      ))}
    </article>
  );
}

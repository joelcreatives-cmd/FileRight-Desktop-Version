import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, AlertTriangle, Info, Lightbulb, BookOpen } from "lucide-react";
import { getArticle, KB_ARTICLES } from "@/content/kb/articles";
import type { KbSection } from "@/lib/advisor/types";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return KB_ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const article = getArticle(slug);
  return { title: article?.title ?? "Knowledge Base" };
}

export default async function KbArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article) notFound();

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/advisor" className="hover:text-foreground transition-colors">
          Advisor
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href="/advisor" className="hover:text-foreground transition-colors">
          Knowledge Base
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-foreground truncate">{article.title}</span>
      </div>

      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-sky-50 flex items-center justify-center">
            <BookOpen className="h-4 w-4 text-sky-500" />
          </div>
          <div className="flex flex-wrap gap-1">
            {article.tags.map((tag) => (
              <span
                key={tag}
                className="inline-block rounded px-2 py-0.5 text-[10px] font-medium bg-muted text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{article.title}</h1>
        <p className="text-muted-foreground text-sm">{article.summary}</p>
      </div>

      {/* Article content */}
      <div className="space-y-8 prose-sm max-w-none">
        {article.sections.map((section, i) => (
          <ArticleSection key={i} section={section} />
        ))}
      </div>

      {/* Footer nav */}
      <div className="border-t pt-6 flex items-center justify-between">
        <Link
          href="/advisor"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          ← Back to Advisor
        </Link>
        <div className="flex gap-3">
          {KB_ARTICLES.filter((a) => a.slug !== article.slug)
            .slice(0, 2)
            .map((related) => (
              <Link
                key={related.slug}
                href={`/advisor/kb/${related.slug}`}
                className="text-xs text-primary hover:underline"
              >
                {related.title} →
              </Link>
            ))}
        </div>
      </div>
    </div>
  );
}

function ArticleSection({ section }: { section: KbSection }) {
  return (
    <div className="space-y-3">
      {section.heading && (
        <h2 className="text-base font-semibold text-foreground">{section.heading}</h2>
      )}

      {section.callout && (
        <Callout type={section.callout.type} text={section.callout.text} />
      )}

      {section.body && (
        <div className="space-y-2">
          {section.body.split("\n\n").map((para, i) => (
            <p key={i} className="text-sm text-foreground leading-relaxed whitespace-pre-line">
              {para}
            </p>
          ))}
        </div>
      )}

      {section.items && section.items.length > 0 && (
        <ul className="space-y-1.5 mt-1">
          {section.items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />
              <span className="text-foreground leading-relaxed">{item}</span>
            </li>
          ))}
        </ul>
      )}

      {section.cite && (
        <p className="text-xs text-muted-foreground border-l-2 border-border pl-3 mt-2">
          {section.cite}
        </p>
      )}
    </div>
  );
}

function Callout({ type, text }: { type: "warning" | "info" | "tip"; text: string }) {
  const styles = {
    warning: {
      border: "border-amber-400/40 bg-amber-50/60",
      icon: AlertTriangle,
      iconColor: "text-amber-500",
    },
    info: {
      border: "border-blue-300/40 bg-blue-50/40",
      icon: Info,
      iconColor: "text-blue-500",
    },
    tip: {
      border: "border-emerald-300/40 bg-emerald-50/40",
      icon: Lightbulb,
      iconColor: "text-emerald-500",
    },
  };
  const s = styles[type];
  const Icon = s.icon;

  return (
    <div className={`rounded-lg border p-3 flex items-start gap-2.5 ${s.border}`}>
      <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${s.iconColor}`} />
      <p className="text-sm leading-relaxed">{text}</p>
    </div>
  );
}

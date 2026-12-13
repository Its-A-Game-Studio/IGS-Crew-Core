import { Fragment, type ReactNode } from 'react';
import { marked, type Tokens } from 'marked';
import { ExternalLink } from 'lucide-react';

// Render only known elements. Raw HTML stays text, and images never trigger remote requests.
function render(tokens: Tokens.Generic[]): ReactNode {
  return tokens.map((t, i) => {
    const content = t.tokens ? render(t.tokens) : t.text;
    switch (t.type) {
      case 'space': return null;
      case 'heading': {
        const Heading = t.depth === 1 ? 'h4' : t.depth === 2 ? 'h5' : 'h6';
        return <Heading key={i} className={t.depth === 1 ? 'text-lg font-bold' : 'font-bold'}>{content}</Heading>;
      }
      case 'paragraph': return <p key={i}>{content}</p>;
      case 'strong': return <strong key={i}>{content}</strong>;
      case 'em': return <em key={i}>{content}</em>;
      case 'del': return <del key={i}>{content}</del>;
      case 'br': return <br key={i} />;
      case 'hr': return <hr key={i} />;
      case 'code': return <pre key={i} className="overflow-auto bg-neutral-500/10 p-2"><code>{t.text}</code></pre>;
      case 'codespan': return <code key={i} className="bg-neutral-500/10 px-1">{t.text}</code>;
      case 'blockquote': return <blockquote key={i} className="border-l-2 border-accent pl-3">{content}</blockquote>;
      case 'list': {
        const List = t.ordered ? 'ol' : 'ul';
        return <List key={i} start={t.start || undefined} className={t.ordered ? 'list-decimal pl-5' : 'list-disc pl-5'}>
          {t.items.map((item: Tokens.ListItem, j: number) => <li key={j}>{render(item.tokens)}</li>)}
        </List>;
      }
      case 'link': {
        const url = URL.canParse(t.href) ? new URL(t.href) : null;
        if (!url || !['https:', 'http:'].includes(url.protocol)) return <Fragment key={i}>{content}</Fragment>;
        const drive = url.hostname === 'drive.google.com';
        return <a key={i} href={url.href} target="_blank" rel="noopener noreferrer"
          title={url.href} className="text-blue-700 dark:text-sky-300 underline underline-offset-2 font-medium">
          {drive && t.text === t.href ? 'Open in Google Drive' : content}
          <ExternalLink className="inline ml-1 size-3" aria-hidden />
        </a>;
      }
      default: return <Fragment key={i}>{content ?? t.raw}</Fragment>;
    }
  });
}

export function TaskMarkdown({ source }: { source: string }) {
  return <div className="leading-relaxed text-neutral-700 dark:text-neutral-300 [overflow-wrap:anywhere] space-y-2 [&_li]:my-1 [&_h6]:mt-4">
    {render(marked.lexer(source, { gfm: true, breaks: true }))}
  </div>;
}

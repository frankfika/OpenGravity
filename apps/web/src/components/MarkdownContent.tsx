import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';

export function MarkdownContent({ children }: { children: string }) {
  return (
    <div className="space-y-3 min-w-0 [overflow-wrap:anywhere] break-words text-sm leading-relaxed text-neutral-700">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
          h1: ({ children }) => <h3 className="text-xl font-bold text-neutral-900">{children}</h3>,
          h2: ({ children }) => <h3 className="text-lg font-semibold text-neutral-900">{children}</h3>,
          h3: ({ children }) => <h4 className="text-base font-semibold text-neutral-900">{children}</h4>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
          a: ({ children, href }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-700 underline underline-offset-2"
            >
              {children}
            </a>
          ),
          img: ({ src, alt }) =>
            src ? (
              <img
                referrerPolicy="no-referrer"
                src={src}
                alt={alt ?? ''}
                loading="lazy"
                className="max-h-[600px] max-w-full rounded-lg object-contain"
              />
            ) : (
              <span>{alt}</span>
            ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-neutral-300 pl-4 text-neutral-600">
              {children}
            </blockquote>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-lg bg-neutral-100 p-3 text-xs">{children}</pre>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left [&_td]:border [&_td]:border-neutral-200 [&_td]:p-2 [&_th]:border [&_th]:border-neutral-200 [&_th]:p-2">
                {children}
              </table>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

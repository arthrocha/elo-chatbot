import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function MessageBody({
  content,
  markdown = false,
}: {
  content: string;
  markdown?: boolean;
}) {
  if (!markdown) return <div className="message-bubble">{content}</div>;

  return (
    <div className="message-bubble message-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
          // Model-generated image URLs must not trigger automatic downloads.
          img: ({ alt }) => <span>{alt}</span>,
          table: ({ children }) => (
            <div
              className="markdown-table-scroll"
              tabIndex={0}
              aria-label="Tabela da resposta"
            >
              <table>{children}</table>
            </div>
          ),
          pre: ({ children }) => (
            <pre tabIndex={0} aria-label="Bloco de código">
              {children}
            </pre>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// LLM replies often use markdown (lists, bold, tables). react-markdown turns it
// into React elements without raw HTML, so a reply can't inject scripts.
// remark-gfm adds GitHub-style tables, strikethrough and task lists.
const components: Components = {
  p: (props) => <p className="my-2 first:mt-0 last:mb-0" {...props} />,
  ul: (props) => <ul className="my-2 list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal space-y-1 pl-5" {...props} />,
  a: (props) => (
    <a className="text-brand underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />
  ),
  h1: (props) => <h3 className="mb-1 mt-3 font-medium first:mt-0" {...props} />,
  h2: (props) => <h3 className="mb-1 mt-3 font-medium first:mt-0" {...props} />,
  h3: (props) => <h3 className="mb-1 mt-3 font-medium first:mt-0" {...props} />,
  strong: (props) => <strong className="font-semibold" {...props} />,
  code: (props) => <code className="rounded bg-secondary px-1 py-0.5 font-mono text-sm" {...props} />,
  pre: (props) => (
    <pre className="my-2 overflow-x-auto rounded-md bg-secondary p-3 text-sm [&_code]:bg-transparent [&_code]:p-0" {...props} />
  ),
  blockquote: (props) => (
    <blockquote className="my-2 border-l-2 border-brand pl-3 text-muted-foreground" {...props} />
  ),
  table: (props) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...props} />
    </div>
  ),
  th: (props) => <th className="border-b px-2 py-1.5 text-left font-medium" {...props} />,
  td: (props) => <td className="border-b px-2 py-1.5 align-top" {...props} />,
};

export function MarkdownReply({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {content}
    </ReactMarkdown>
  );
}

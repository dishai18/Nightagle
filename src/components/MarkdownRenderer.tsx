import React, { useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Check, Copy } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
}

interface Segment {
  type: 'html' | 'code';
  content: string;
  lang?: string;
}

marked.setOptions({
  gfm: true,
  breaks: true,
});

function splitCodeSegments(raw: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const mdPart = raw.slice(lastIndex, match.index);
      const parsed = marked.parse(mdPart, { async: false }) as string;
      const clean = DOMPurify.sanitize(parsed, {
        ALLOWED_TAGS: [
          'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'del', 'code',
          'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'hr',
        ],
        ALLOWED_ATTR: ['href', 'target', 'rel'],
      });
      segments.push({ type: 'html', content: clean });
    }
    segments.push({
      type: 'code',
      lang: match[1] || 'text',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const mdPart = raw.slice(lastIndex);
    const parsed = marked.parse(mdPart, { async: false }) as string;
    const clean = DOMPurify.sanitize(parsed, {
      ALLOWED_TAGS: [
        'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'del', 'code',
        'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'hr',
      ],
      ALLOWED_ATTR: ['href', 'target', 'rel'],
    });
    segments.push({ type: 'html', content: clean });
  }

  return segments;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const segments = useMemo(() => splitCodeSegments(content), [content]);

  const handleCopyCode = async (code: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="na-markdown text-[15px] leading-relaxed">
      {segments.map((seg, idx) =>
        seg.type === 'code' ? (
          <div key={idx} className="my-2.5 overflow-hidden rounded-xl border border-[#2D183E]/15 dark:border-white/10 bg-[#17121F]">
            <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-white/10 text-xs text-purple-200/80 font-mono">
              <span>{seg.lang}</span>
              <button
                type="button"
                onClick={() => handleCopyCode(seg.content, idx)}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-white/10 text-purple-100 transition-colors min-h-[28px]"
                aria-label={`Copy ${seg.lang} code`}
              >
                {copiedIdx === idx ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedIdx === idx ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="!m-0 !border-0 !rounded-none">
              <code>{seg.content}</code>
            </pre>
          </div>
        ) : (
          <div
            key={idx}
            dangerouslySetInnerHTML={{ __html: seg.content }}
          />
        )
      )}
    </div>
  );
};

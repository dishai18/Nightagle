import React, { useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Check, Copy } from 'lucide-react';
import { highlightCodeToHtml, injectMathHtmlMarkers } from '../core/markdownRich';

let monoFontLoaded = false;
function ensureMonoFontLoaded(): void {
  if (monoFontLoaded || typeof document === 'undefined') return;
  monoFontLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap';
  document.head.appendChild(link);
}

interface MarkdownRendererProps {
  content: string;
}

interface Segment {
  type: 'html' | 'code';
  content: string;
  highlightedHtml?: string;
  lang?: string;
}

marked.setOptions({
  gfm: true,
  breaks: true,
});

function sanitizeRichMarkdownPart(mdPart: string): string {
  const { processed, mathBlocks } = injectMathHtmlMarkers(mdPart);
  let restored = marked.parse(processed, { async: false }) as string;
  for (const [token, block] of mathBlocks.entries()) {
    const wrapped = block.display
      ? `<div class="na-math-display">${block.html}</div>`
      : `<span class="na-math-inline">${block.html}</span>`;
    restored = restored.split(token).join(wrapped);
  }
  return DOMPurify.sanitize(restored, {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'del', 'code', 'span', 'div', 'sup', 'sub',
      'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'hr',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class'],
  });
}

function splitCodeSegments(raw: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const mdPart = raw.slice(lastIndex, match.index);
      segments.push({ type: 'html', content: sanitizeRichMarkdownPart(mdPart) });
    }
    const lang = match[1] || 'text';
    const rawCode = match[2].replace(/\n$/, '');
    const highlightedHtml = DOMPurify.sanitize(highlightCodeToHtml(rawCode, lang), {
      ALLOWED_TAGS: ['span'],
      ALLOWED_ATTR: ['class'],
    });
    segments.push({
      type: 'code',
      lang,
      content: rawCode,
      highlightedHtml,
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    const mdPart = raw.slice(lastIndex);
    segments.push({ type: 'html', content: sanitizeRichMarkdownPart(mdPart) });
  }

  return segments;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const segments = useMemo(() => splitCodeSegments(content), [content]);

  useEffect(() => {
    if (segments.some((s) => s.type === 'code')) {
      ensureMonoFontLoaded();
    }
  }, [segments]);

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
              <code dangerouslySetInnerHTML={{ __html: seg.highlightedHtml || '' }} />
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

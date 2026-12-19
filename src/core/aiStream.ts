export interface SseChatEvent {
  type: 'status' | 'delta' | 'done' | 'error';
  phase?: 'thinking' | 'streaming';
  text?: string;
  error?: string;
  quotaExhausted?: boolean;
  providerUsed?: string;
  modelUsed?: string;
}

interface InteractionContentPartLike {
  type?: string;
  text?: string;
}

interface InteractionStepLike {
  type?: string;
  content?: InteractionContentPartLike[] | unknown;
}

export interface InteractionResponseLike {
  output_text?: string;
  steps?: InteractionStepLike[];
}

export function extractInteractionText(interaction: InteractionResponseLike | null | undefined): string {
  if (!interaction) return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text;
  }
  if (!Array.isArray(interaction.steps)) return '';

  const chunks: string[] = [];
  for (const step of interaction.steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const part of step.content) {
      if (part && part.type === 'text' && typeof part.text === 'string') {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join('');
}

export function parseSseBuffer(rawBuffer: string): {
  events: SseChatEvent[];
  remainder: string;
} {
  const normalized = rawBuffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const events: SseChatEvent[] = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const payload = dataLines.join('\n').trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload) as SseChatEvent;
      if (parsed && typeof parsed.type === 'string') {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed partial/comment frames
    }
  }

  return { events, remainder };
}

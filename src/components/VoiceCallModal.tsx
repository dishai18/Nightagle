import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Pause, PhoneOff, Play, Send, Volume2, VolumeX } from 'lucide-react';

interface VoiceCallModalProps {
  open: boolean;
  onClose: () => void;
  onSendTurn: (spokenText: string) => Promise<string>;
  language: 'en' | 'hi' | 'hinglish';
}

const MALE_VOICE_HINTS = [
  'rishi', 'prabhat', 'madhur', 'daniel', 'george', 'arthur', 'ryan',
  'oliver', 'david', 'mark', 'alex', 'guy', 'christopher', 'hemant', 'neel', 'male',
];
const FEMALE_VOICE_HINTS = [
  'samantha', 'victoria', 'karen', 'moira', 'veena', 'lekha', 'swara', 'neerja',
  'zira', 'hazel', 'aria', 'jenny', 'susan', 'female', 'kalpana', 'heera',
];

function classifyVoiceGender(voice: SpeechSynthesisVoice): 'male' | 'female' | 'unknown' {
  const n = voice.name.toLowerCase();
  if (MALE_VOICE_HINTS.some((h) => n.includes(h))) return 'male';
  if (FEMALE_VOICE_HINTS.some((h) => n.includes(h))) return 'female';
  return 'unknown';
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block shown on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/#{1,6}\s*/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export const VoiceCallModal: React.FC<VoiceCallModalProps> = ({
  open,
  onClose,
  onSendTurn,
  language,
}) => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [enVoiceName, setEnVoiceName] = useState<string>(() => localStorage.getItem('na_voice_en') || '');
  const [hiVoiceName, setHiVoiceName] = useState<string>(() => localStorage.getItem('na_voice_hi') || '');
  const [rate, setRate] = useState<number>(() => Number(localStorage.getItem('na_voice_rate') || '1.0'));
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [needsManualVoicePick, setNeedsManualVoicePick] = useState(false);
  const [fallbackText, setFallbackText] = useState('');
  const [transcript, setTranscript] = useState<Array<{ who: 'You' | 'Nightangle'; text: string }>>([]);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);

  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);

      const enMale = list.find((v) => v.lang.startsWith('en') && classifyVoiceGender(v) === 'male');
      const hiMale = list.find((v) => v.lang.startsWith('hi') && classifyVoiceGender(v) === 'male');

      if (!enVoiceName) {
        if (enMale) {
          setEnVoiceName(enMale.name);
        } else if (list.length > 0) {
          // Never silently switch to a female voice! Ask the user to preview & choose.
          setNeedsManualVoicePick(true);
        }
      }
      if (!hiVoiceName && hiMale) {
        setHiVoiceName(hiMale.name);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [open, enVoiceName, hiVoiceName]);

  // Immediately stop audio & release microphone on close
  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
      setIsListening(false);
      setIsSpeaking(false);
    }
  }, [open]);

  const enVoices = useMemo(() => voices.filter((v) => v.lang.startsWith('en')), [voices]);
  const hiVoices = useMemo(() => voices.filter((v) => v.lang.startsWith('hi')), [voices]);

  const speakText = (rawText: string, overrideVoiceName?: string) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = stripMarkdownForSpeech(rawText);
    if (!clean) return;
    const utter = new SpeechSynthesisUtterance(clean);
    const chosenName = overrideVoiceName || (language === 'hi' ? hiVoiceName || enVoiceName : enVoiceName);
    const matched = voices.find((v) => v.name === chosenName);
    if (matched) utter.voice = matched;
    utter.rate = rate;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const handleUserUtterance = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscript((prev) => [...prev, { who: 'You', text: clean }]);
    try {
      const reply = await onSendTurn(clean);
      setTranscript((prev) => [...prev, { who: 'Nightangle', text: reply }]);
      speakText(reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not complete voice turn.';
      setTranscript((prev) => [...prev, { who: 'Nightangle', text: msg }]);
    }
  };

  const toggleListening = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };

    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setPermissionNotice('Browser speech recognition is unavailable here. Use the text input below to continue the call.');
      return;
    }

    // Interrupt Nightangle speech immediately when user taps mic
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setPermissionNotice(null);

    const rec = new SR();
    rec.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      if (spoken) void handleUserUtterance(spoken);
    };
    rec.onerror = (ev) => {
      setPermissionNotice(`Microphone or speech recognition notice: ${ev.error}. Text fallback works anytime.`);
      setIsListening(false);
    };
    rec.onend = () => {
      setIsListening(false);
    };
    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
  };

  const handleEndCall = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setIsSpeaking(false);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nightangle Voice Call"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 sm:p-6 shadow-xl max-h-[90vh] flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#8A2D58] to-[#5E3A8C] flex items-center justify-center nightangle-orb">
              <span className="w-3.5 h-3.5 rounded-full bg-[#FDE8F2]" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold">Nightangle Voice Call</h2>
              <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                Free device speech synthesis · {isSpeaking ? 'Speaking' : isListening ? 'Listening' : 'Ready'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEndCall}
            className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-rose-700"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End call</span>
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 text-xs text-[#524361] dark:text-[#C9BBD8]">
          Microphone access and browser speech recognition depend on your browser/OS permissions. Voice preferences are saved per device, and your microphone releases immediately when you end the call.
        </div>

        {needsManualVoicePick && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-3 text-xs text-amber-900 dark:text-amber-200">
            No clear male device voice was auto-detected. Preview and choose your preferred voice below — Nightangle never switches voices silently.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <label htmlFor="na-voice-en" className="font-medium block">English Voice (Male default)</label>
            <div className="flex gap-1.5">
              <select
                id="na-voice-en"
                value={enVoiceName}
                onChange={(e) => {
                  setEnVoiceName(e.target.value);
                  localStorage.setItem('na_voice_en', e.target.value);
                  setNeedsManualVoicePick(false);
                }}
                className="flex-1 min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5"
              >
                <option value="">Select English voice…</option>
                {(enVoices.length > 0 ? enVoices : voices).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => speakText('Hey, this is Nightangle. Ready to check your schedule?', enVoiceName)}
                className="min-h-[40px] px-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] font-medium"
              >
                Sample
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="na-voice-hi" className="font-medium block">Hindi Voice</label>
            <div className="flex gap-1.5">
              <select
                id="na-voice-hi"
                value={hiVoiceName}
                onChange={(e) => {
                  setHiVoiceName(e.target.value);
                  localStorage.setItem('na_voice_hi', e.target.value);
                }}
                className="flex-1 min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5"
              >
                <option value="">Select Hindi voice…</option>
                {(hiVoices.length > 0 ? hiVoices : voices).map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => speakText('Namaste, main Nightangle hoon. Aaj ki padhai shuru karein?', hiVoiceName)}
                className="min-h-[40px] px-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] font-medium"
              >
                Sample
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <label className="flex items-center gap-2">
            <span>Speed ({rate.toFixed(1)}x)</span>
            <input
              type="range"
              min="0.8"
              max="1.4"
              step="0.1"
              value={rate}
              onChange={(e) => {
                const v = Number(e.target.value);
                setRate(v);
                localStorage.setItem('na_voice_rate', String(v));
              }}
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMuted((m) => !m);
                if ('speechSynthesis' in window) window.speechSynthesis.cancel();
              }}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] inline-flex items-center gap-1.5"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{muted ? 'Unmute' : 'Mute'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!('speechSynthesis' in window)) return;
                if (paused) {
                  window.speechSynthesis.resume();
                  setPaused(false);
                } else {
                  window.speechSynthesis.pause();
                  setPaused(true);
                }
              }}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] inline-flex items-center gap-1.5"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-[140px] max-h-[220px] overflow-y-auto rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 space-y-2 text-sm">
          {transcript.length === 0 ? (
            <p className="text-xs text-[#6B5B7B] dark:text-[#A998BC]">
              Live call transcript will appear here. Tap Speak or type below.
            </p>
          ) : (
            transcript.map((item, i) => (
              <div key={i} className={item.who === 'You' ? 'text-right' : 'text-left'}>
                <span className="text-[11px] font-semibold text-[var(--na-wine)] block">{item.who}</span>
                <span className="inline-block rounded-xl bg-[var(--na-surface)] border border-[var(--na-border)] px-3 py-1.5">
                  {item.text}
                </span>
              </div>
            ))
          )}
        </div>

        {permissionNotice && (
          <p className="text-xs text-amber-700 dark:text-amber-300">{permissionNotice}</p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!fallbackText.trim()) return;
            const txt = fallbackText;
            setFallbackText('');
            void handleUserUtterance(txt);
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleListening}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-medium inline-flex items-center gap-2 ${
              isListening
                ? 'bg-rose-600 text-white'
                : 'bg-[var(--na-wine)] text-white'
            }`}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{isListening ? 'Stop' : 'Speak'}</span>
          </button>
          <input
            type="text"
            value={fallbackText}
            onChange={(e) => setFallbackText(e.target.value)}
            placeholder="Text fallback during call…"
            aria-label="Text fallback during voice call"
            className="flex-1 min-h-[44px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-3 text-sm"
          />
          <button
            type="submit"
            aria-label="Send voice fallback text"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] inline-flex items-center justify-center"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

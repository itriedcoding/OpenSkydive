import { useEffect, useRef, useState } from 'react';

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternativeLike;
}

interface SpeechEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}

interface SpeechErrorLike {
  error?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechErrorLike) => void) | null;
  onresult: ((event: SpeechEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return candidate.SpeechRecognition || candidate.webkitSpeechRecognition || null;
}

/**
 * Live voice input using the browser SpeechRecognition API.
 * Final phrases are sent to onFinal; interim words are sent to onInterim.
 */
export function useSpeechInput(
  active: boolean,
  onFinal: (text: string) => void,
  onInterim: (text: string) => void,
  onError: (message: string) => void,
): { listening: boolean; supported: boolean } {
  const [listening, setListening] = useState(false);
  const [supported] = useState(() => getRecognitionConstructor() !== null);
  const finalRef = useRef(onFinal);
  const interimRef = useRef(onInterim);
  const errorRef = useRef(onError);
  finalRef.current = onFinal;
  interimRef.current = onInterim;
  errorRef.current = onError;

  useEffect(() => {
    if (!active) {
      setListening(false);
      interimRef.current('');
      return;
    }

    const Recognition = getRecognitionConstructor();
    if (!Recognition) {
      errorRef.current('Voice input is not supported in this browser. Use Chrome or Edge, or keep typing.');
      return;
    }

    let want = true;
    let restartTimer = 0;
    let recognition: SpeechRecognitionLike | null = null;

    const stopWithError = (message: string) => {
      want = false;
      errorRef.current(message);
    };

    const start = () => {
      if (!want) return;
      const rec = new Recognition();
      recognition = rec;
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (want) setListening(true);
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result[0]?.transcript?.trim() ?? '';
          if (!transcript) continue;
          if (result.isFinal) {
            interimRef.current('');
            finalRef.current(transcript);
          } else {
            interim += transcript;
          }
        }
        if (interim) interimRef.current(interim);
      };

      rec.onerror = (event) => {
        const code = event.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          stopWithError('Microphone access was blocked. Allow the microphone in your browser, or switch to Typing.');
        } else if (code === 'audio-capture') {
          stopWithError('No microphone was found. Connect a microphone, or switch to Typing.');
        } else if (code === 'network') {
          stopWithError('Speech recognition needs a network connection in this browser. You can keep typing.');
        } else if (code === 'language-not-supported') {
          stopWithError('Speech recognition is not available for this language in this browser.');
        }
        // "no-speech" and "aborted" are normal; onend restarts listening.
      };

      rec.onend = () => {
        if (recognition === rec) setListening(false);
        if (want) {
          window.clearTimeout(restartTimer);
          restartTimer = window.setTimeout(start, 320);
        }
      };

      try {
        rec.start();
      } catch {
        // Chrome throws if start is called while a session is still open. Retry shortly.
        if (want) {
          window.clearTimeout(restartTimer);
          restartTimer = window.setTimeout(start, 500);
        }
      }
    };

    start();

    return () => {
      want = false;
      window.clearTimeout(restartTimer);
      const rec = recognition;
      recognition = null;
      if (rec) {
        rec.onend = null;
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        try {
          rec.abort();
        } catch {
          // Ignore shutdown races in the browser's speech service.
        }
      }
      setListening(false);
      interimRef.current('');
    };
  }, [active]);

  return { listening, supported };
}

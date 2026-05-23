import { useCallback, useEffect, useRef, useState } from 'react';

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

/**
 * useSpeech — wraps the Web Speech API for live transcription.
 * @param {function} onFinalResult - called with final transcript string
 */
export function useSpeech(onFinalResult) {
  const [isSupported] = useState(() => !!SpeechRecognition);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');

  const recognitionRef = useRef(null);
  const shouldRestartRef = useRef(false);
  const onFinalRef = useRef(onFinalResult);

  // Keep callback ref fresh
  useEffect(() => { onFinalRef.current = onFinalResult; }, [onFinalResult]);

  useEffect(() => {
    if (!isSupported) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      console.log('🎤 Speech recognition started');
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let final = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          final += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }

      setInterimTranscript(interim);

      if (final.trim()) {
        console.log('🗣 Final transcript:', final.trim());
        onFinalRef.current?.(final.trim());
        setInterimTranscript('');
      }
    };

    recognition.onerror = (event) => {
      // 'no-speech' is normal — ignore it
      if (event.error === 'no-speech') return;
      console.warn('🎤 Speech error:', event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      console.log('🎤 Speech recognition ended');
      // Auto-restart if we didn't intentionally stop
      if (shouldRestartRef.current) {
        try {
          recognition.start();
        } catch {
          setIsListening(false);
          shouldRestartRef.current = false;
        }
      } else {
        setIsListening(false);
        setInterimTranscript('');
      }
    };

    recognitionRef.current = recognition;

    return () => {
      shouldRestartRef.current = false;
      try { recognition.abort(); } catch { /* ignore */ }
    };
  }, [isSupported]);

  const start = useCallback(() => {
    if (!isSupported || isListening) return;
    shouldRestartRef.current = true;
    try {
      recognitionRef.current?.start();
    } catch (err) {
      console.warn('Could not start recognition:', err);
    }
  }, [isSupported, isListening]);

  const stop = useCallback(() => {
    shouldRestartRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch { /* ignore */ }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  return { isSupported, isListening, interimTranscript, start, stop };
}

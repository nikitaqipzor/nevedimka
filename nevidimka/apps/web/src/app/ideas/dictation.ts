import { useEffect, useRef, useState } from "react";

type SpeechResults = ArrayLike<{ 0: { transcript: string } }>;
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { results: SpeechResults }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function speechApi() {
  const browser = window as SpeechWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const fallback = "Можно надиктовать с клавиатуры телефона или ввести текст.";

export function useDictation(text: string, setText: (value: string) => void) {
  const active = useRef<Recognition | null>(null);
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("");

  useEffect(() => {
    setSupported(Boolean(speechApi()));
    return () => {
      const current = active.current;
      active.current = null;
      current?.abort();
    };
  }, []);

  function toggle() {
    try {
      if (active.current) {
        active.current.stop();
        return;
      }
      const Speech = speechApi();
      if (!Speech) return setHint(fallback);
      const recognition = new Speech();
      active.current = recognition;
      recognition.lang = "ru-RU";
      recognition.continuous = true;
      recognition.interimResults = true;
      let spoken = "";
      recognition.onresult = ({ results }) => {
        if (active.current !== recognition) return;
        // The API resends earlier fragments, replacing its interim hypotheses.
        const phrase = Array.from(results, part => part[0]?.transcript.trim()).filter(Boolean).join(" ");
        if (phrase) {
          spoken = phrase;
          setText([text.trimEnd(), spoken].filter(Boolean).join(" "));
        }
      };
      function finish(message: string) {
        if (active.current !== recognition) return;
        active.current = null;
        setListening(false);
        setHint(message);
      }
      recognition.onerror = ({ error }) => {
        if (active.current !== recognition) return;
        if (error !== "no-speech") setSupported(false);
        const reason = error === "not-allowed" || error === "service-not-allowed"
          ? "Нет доступа к микрофону." : "Диктовка прервалась.";
        finish(reason + " " + fallback);
      };
      recognition.onend = () => finish(spoken ? "Проверь текст перед сохранением." : "Речь не распознана. Попробуй ещё раз.");
      setHint("");
      setListening(true);
      recognition.start();
    } catch {
      active.current = null;
      setListening(false);
      setSupported(false);
      setHint("Диктовка недоступна. " + fallback);
    }
  }

  return { listening, supported, hint, toggle, clearHint: () => setHint("") };
}

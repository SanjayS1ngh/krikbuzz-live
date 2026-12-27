import { useEffect, useRef, useState } from 'react';

// Speaking a question, with the browser's own speech recognition: nothing to install and
// no extra cost. Not every browser has it (Firefox doesn't); then `supported` is false
// and the app shows no microphone.
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

const PROBLEMS = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings.',
  'service-not-allowed': "Voice doesn't work here. Try opening the site in your browser.",
  'audio-capture': 'No microphone found.',
  'no-speech': "I didn't hear anything. Tap the microphone and try again.",
  network: 'Voice needs an internet connection.',
};
const language = () => (navigator.language?.startsWith('hi') ? 'hi-IN' : 'en-IN');

// onHearing(text) while the fan speaks, onHeard(text) once they are done.
export function useVoice({ onHearing, onHeard }) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState(null);
  const recognition = useRef(null);
  const latest = useRef(null);
  latest.current = { onHearing, onHeard };
  useEffect(() => () => recognition.current?.abort(), []); // left the page: stop listening

  function start() {
    setProblem(null);
    globalThis.speechSynthesis?.cancel(); // don't listen to our own voice
    unlockSpeech();
    const r = new Recognition();
    let heard = '';
    r.lang = language();
    r.interimResults = true;
    r.onresult = (event) => {
      heard = [...event.results].map((result) => result[0].transcript).join('').trim();
      latest.current.onHearing(heard);
    };
    r.onerror = (event) => {
      heard = '';
      if (event.error !== 'aborted') setProblem(PROBLEMS[event.error] ?? "Voice didn't work. Please type your question.");
    };
    r.onend = () => {
      setListening(false);
      if (heard) latest.current.onHeard(heard);
    };
    recognition.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setProblem("Voice didn't start. Please try again.");
    }
  }

  return {
    supported: Boolean(Recognition),
    listening,
    problem,
    clearProblem: () => setProblem(null),
    toggle: () => (listening ? recognition.current.stop() : start()),
  };
}

// iPhones only let a page speak if it first spoke during a tap.
function unlockSpeech() {
  if (globalThis.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}

// Reads an answer out loud. A question asked by voice gets its answer by voice.
export function speak(text) {
  if (!globalThis.speechSynthesis) return;
  const words = new SpeechSynthesisUtterance(text.replace(/(\d+)\/(\d+)/g, '$1 for $2')); // 82/1 is said "82 for 1"
  words.lang = /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN';
  speechSynthesis.cancel();
  speechSynthesis.speak(words);
}

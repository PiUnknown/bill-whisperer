// Lane: G — One follow-up voice question per bill using MediaRecorder (max 15s), with mic-denial messaging and tap-to-play answer.
"use client";

import { useEffect, useRef, useState } from "react";
import type { AskResponse, Lang, ParsedBill } from "@/lib/contract";
import { ApiError, askQuestion, base64ToAudioUrl } from "@/client/api";
import {
  MAX_QUESTION_MS,
  RecorderError,
  startQuestionRecording,
  type ActiveRecording,
} from "@/client/recorder";

export interface AskButtonProps {
  bill: ParsedBill;
  language: Lang;
}

type AskPhase = "idle" | "recording" | "sending" | "answered";

const MAX_SECONDS = Math.floor(MAX_QUESTION_MS / 1000);

export function AskButton({ bill, language }: AskButtonProps) {
  const [phase, setPhase] = useState<AskPhase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const recordingRef = useRef<ActiveRecording | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      recordingRef.current?.cancel();
      abortRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== "recording") return;
    setSeconds(0);
    const id = setInterval(() => {
      setSeconds((prev) => (prev < MAX_SECONDS ? prev + 1 : MAX_SECONDS));
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  async function handleStartRecording() {
    if (phase !== "idle") return;
    setErrorMessage(null);
    setPlaybackError(null);

    let active: ActiveRecording;
    try {
      active = await startQuestionRecording({
        maxDurationMs: MAX_QUESTION_MS,
      });
    } catch (error) {
      if (error instanceof RecorderError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Could not access the microphone.");
      }
      setPhase("idle");
      return;
    }

    recordingRef.current = active;
    setPhase("recording");

    try {
      const audioBlob = await active.result;
      recordingRef.current = null;
      setPhase("sending");

      const controller = new AbortController();
      abortRef.current = controller;
      const res = await askQuestion(
        {
          audio: audioBlob,
          bill,
          language,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;

      const nextUrl = res.audioBase64
        ? base64ToAudioUrl(res.audioBase64)
        : null;
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
      audioUrlRef.current = nextUrl;
      setAudioUrl(nextUrl);
      setAnswer(res);
      setPhase("answered");
    } catch (error) {
      recordingRef.current = null;
      if (error instanceof DOMException && error.name === "AbortError") {
        setPhase("idle");
        return;
      }
      if (error instanceof RecorderError) {
        setErrorMessage(error.message);
      } else if (error instanceof ApiError) {
        setErrorMessage(
          error.code === "disabled"
            ? "Voice follow-up questions are currently disabled."
            : error.code === "busy"
              ? "Service is busy right now. Please try your question again."
              : "Could not answer your question right now. Please try again.",
        );
      } else {
        setErrorMessage("Could not send your question. Please try again.");
      }
      setPhase("idle");
    } finally {
      abortRef.current = null;
    }
  }

  function handleStopAndSend() {
    recordingRef.current?.stop();
  }

  function handleCancelRecording() {
    recordingRef.current?.cancel();
    recordingRef.current = null;
    setPhase("idle");
  }

  function handlePlayAnswer() {
    if (!audioUrl) return;
    setPlaybackError(null);

    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    if (!audioRef.current) {
      const audio = new Audio(audioUrl);
      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => {
        setIsPlaying(false);
        setPlaybackError("Audio could not play. Read the answer above.");
      };
      audioRef.current = audio;
    } else {
      audioRef.current.currentTime = 0;
    }

    void audioRef.current
      .play()
      .then(() => {
        setIsPlaying(true);
      })
      .catch(() => {
        setIsPlaying(false);
        setPlaybackError("Tap play again or read the answer above.");
      });
  }

  return (
    <section className="audit-section ask-panel" aria-labelledby="ask-heading">
      <div className="audit-section-head">
        <h2 id="ask-heading" className="mono-label">
          Follow-Up Question
        </h2>
        <span className="mono-label">
          {phase === "answered" ? "1 OF 1 USED" : "1 PER BILL"}
        </span>
      </div>

      {phase === "idle" ? (
        <>
          <p className="audit-subtitle">
            Ask one spoken question about this bill (up to {MAX_SECONDS}{" "}
            seconds).
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleStartRecording()}
          >
            Ask a voice question
          </button>
        </>
      ) : null}

      {phase === "recording" ? (
        <div className="ask-recording">
          <div className="ask-recording-head">
            <span className="audit-stamp">RECORDING</span>
            <span className="mono-label mono-figure" aria-hidden="true">
              {seconds}s / {MAX_SECONDS}s
            </span>
          </div>
          <p className="audit-subtitle" role="status" aria-live="polite">
            Recording voice question. Speak clearly; recording stops
            automatically at {MAX_SECONDS} seconds.
          </p>
          <div className="ask-recording-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleStopAndSend}
            >
              Stop and send
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCancelRecording}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {phase === "sending" ? (
        <p className="audit-subtitle" role="status" aria-busy="true">
          Sending your question and waiting for an answer...
        </p>
      ) : null}

      {errorMessage ? (
        <p className="error-notice-sentence is-error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {phase === "answered" && answer ? (
        <div className="ask-answer" aria-live="polite">
          {answer.transcript ? (
            <p className="ask-transcript">
              <span className="mono-label">You asked: </span>
              {answer.transcript}
            </p>
          ) : null}
          <p
            className="script-text"
            lang={language === "hi-IN" ? "hi" : "en"}
          >
            {answer.answer}
          </p>
          {audioUrl ? (
            <button
              type="button"
              className="btn btn-primary"
              aria-pressed={isPlaying}
              onClick={handlePlayAnswer}
            >
              {isPlaying ? "Pause answer" : "Play answer"}
            </button>
          ) : (
            <p className="script-audio-note">
              Voice audio unavailable — read the answer above.
            </p>
          )}
          {playbackError ? (
            <p className="script-audio-note" role="status">
              {playbackError}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

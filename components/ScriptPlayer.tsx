// Lane: G — Displays the counter script in large text and plays cached TTS audio only on user tap.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ErrorCode, Lang, ParsedBill, ScriptResponse } from "@/lib/contract";
import { ApiError, base64ToAudioUrl, requestScript } from "@/client/api";

export interface ScriptPlayerProps {
  bill: ParsedBill;
  findingId: string;
  language: Lang;
  confirmed: boolean;
}

interface CachedEntry {
  response: ScriptResponse;
  audioUrl: string | null;
}

export function ScriptPlayer({
  bill,
  findingId,
  language,
  confirmed,
}: ScriptPlayerProps) {
  const [cache, setCache] = useState<Partial<Record<Lang, CachedEntry>>>({});
  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const urlsToRevokeRef = useRef<string[]>([]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    const urls = urlsToRevokeRef.current;
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  useEffect(() => {
    stopAudio();
    setPlaybackError(null);
  }, [language, findingId, stopAudio]);

  const currentEntry = cache[language] ?? null;

  const fetchForLanguage = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorCode(null);
      try {
        const res = await requestScript(
          {
            bill,
            findingId,
            language,
            confirmed,
          },
          signal,
        );
        if (signal?.aborted) return;
        const audioUrl = res.audioBase64
          ? base64ToAudioUrl(res.audioBase64)
          : null;
        if (audioUrl) {
          urlsToRevokeRef.current.push(audioUrl);
        }
        setCache((prev) => ({
          ...prev,
          [language]: {
            response: res,
            audioUrl,
          },
        }));
      } catch (error) {
        if (
          signal?.aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
        setErrorCode(error instanceof ApiError ? error.code : "upstream");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [bill, findingId, language, confirmed],
  );

  useEffect(() => {
    if (cache[language]) return;
    const controller = new AbortController();
    void fetchForLanguage(controller.signal);
    return () => controller.abort();
  }, [cache, language, fetchForLanguage]);

  function handlePlayToggle() {
    if (!currentEntry?.audioUrl) return;
    setPlaybackError(null);

    if (
      audioRef.current &&
      activeUrlRef.current === currentEntry.audioUrl &&
      !audioRef.current.paused
    ) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    if (!audioRef.current || activeUrlRef.current !== currentEntry.audioUrl) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(currentEntry.audioUrl);
      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => {
        setIsPlaying(false);
        setPlaybackError("Audio could not play on this device. Read the line above.");
      };
      audioRef.current = audio;
      activeUrlRef.current = currentEntry.audioUrl;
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
        setPlaybackError("Tap play again or read the line aloud at the counter.");
      });
  }

  return (
    <div
      className="script-player"
      aria-label="Counter script"
      aria-busy={loading}
    >
      <div className="script-player-head">
        <span className="mono-label">Say At The Counter</span>
        {currentEntry?.response.usedTemplate ? (
          <span className="mono-label script-tag">TEMPLATE</span>
        ) : null}
      </div>

      {loading && !currentEntry ? (
        <p className="audit-subtitle" role="status">
          Preparing counter line...
        </p>
      ) : null}

      {errorCode && !currentEntry ? (
        <div className="script-error" role="alert">
          <p className="error-notice-sentence is-error">
            Could not load the counter line ({errorCode}).
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void fetchForLanguage()}
          >
            Retry counter line
          </button>
        </div>
      ) : null}

      {currentEntry ? (
        <>
          <p
            className="script-text"
            lang={language === "hi-IN" ? "hi" : "en"}
          >
            {currentEntry.response.text}
          </p>

          {currentEntry.audioUrl ? (
            <button
              type="button"
              className="btn btn-primary"
              aria-pressed={isPlaying}
              onClick={handlePlayToggle}
            >
              {isPlaying ? "Pause audio" : "Play counter line"}
            </button>
          ) : (
            <p className="script-audio-note">
              Voice audio unavailable — read this line aloud at the counter.
            </p>
          )}

          {playbackError ? (
            <p className="script-audio-note" role="status">
              {playbackError}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

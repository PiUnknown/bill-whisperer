// Lane: G — MediaRecorder wrapper for short (<= 15s) follow-up voice questions in webm or mp4.

export const MAX_QUESTION_MS = 15_000;

export type RecorderFailureKind =
  | "permission_denied"
  | "no_microphone"
  | "unsupported"
  | "empty_audio"
  | "recorder_error";

export class RecorderError extends Error {
  readonly kind: RecorderFailureKind;

  constructor(kind: RecorderFailureKind, message: string) {
    super(message);
    this.name = "RecorderError";
    this.kind = kind;
  }
}

export interface ActiveRecording {
  mimeType: string;
  result: Promise<Blob>;
  stop: () => void;
  cancel: () => void;
}

const PREFERRED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
] as const;

export function selectSupportedAudioMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  if (typeof MediaRecorder.isTypeSupported !== "function") {
    return "audio/webm";
  }
  for (const candidate of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return null;
}

function mapGetUserMediaError(error: unknown): RecorderError {
  const name = error instanceof DOMException ? error.name : "";
  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "SecurityError"
  ) {
    return new RecorderError(
      "permission_denied",
      "Microphone permission was denied. Allow microphone access in your browser settings to ask a question by voice.",
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return new RecorderError(
      "no_microphone",
      "No microphone was detected on this device.",
    );
  }
  if (name === "NotSupportedError" || name === "TypeError") {
    return new RecorderError(
      "unsupported",
      "Voice recording is not supported in this browser.",
    );
  }
  return new RecorderError(
    "recorder_error",
    "Could not start the microphone. Check that no other app is using it and try again.",
  );
}

export async function startQuestionRecording(options?: {
  maxDurationMs?: number;
  onAutoStop?: () => void;
}): Promise<ActiveRecording> {
  if (
    typeof window === "undefined" ||
    typeof MediaRecorder === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    throw new RecorderError(
      "unsupported",
      "Voice recording is not supported in this browser.",
    );
  }

  const mimeType = selectSupportedAudioMimeType();
  if (!mimeType) {
    throw new RecorderError(
      "unsupported",
      "This browser does not support WebM or MP4 voice recording.",
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    throw mapGetUserMediaError(error);
  }

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType });
  } catch {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    throw new RecorderError(
      "unsupported",
      "Could not initialize audio recorder with WebM or MP4.",
    );
  }

  const chunks: BlobPart[] = [];
  let cancelled = false;
  let settled = false;
  const maxDurationMs = options?.maxDurationMs ?? MAX_QUESTION_MS;

  const cleanupTracks = () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const clearTimer = () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  const result = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      clearTimer();
      cleanupTracks();
      if (settled) return;
      settled = true;
      reject(
        new RecorderError(
          "recorder_error",
          "Recording stopped unexpectedly. Please try again.",
        ),
      );
    };

    recorder.onstop = () => {
      clearTimer();
      cleanupTracks();
      if (settled) return;
      settled = true;
      if (cancelled) {
        reject(new DOMException("Recording cancelled", "AbortError"));
        return;
      }
      const recordedType = recorder.mimeType || mimeType;
      const normalizedType = recordedType.includes("mp4")
        ? "audio/mp4"
        : "audio/webm";
      const blob = new Blob(chunks, { type: normalizedType });
      if (blob.size === 0) {
        reject(
          new RecorderError(
            "empty_audio",
            "No sound was captured. Hold closer to the microphone and try again.",
          ),
        );
        return;
      }
      resolve(blob);
    };
  });

  timeoutId = setTimeout(() => {
    if (recorder.state === "recording") {
      options?.onAutoStop?.();
      recorder.stop();
    }
  }, maxDurationMs);

  recorder.start();

  return {
    mimeType,
    result,
    stop: () => {
      clearTimer();
      if (recorder.state === "recording") {
        recorder.stop();
      } else {
        cleanupTracks();
      }
    },
    cancel: () => {
      cancelled = true;
      clearTimer();
      if (recorder.state === "recording") {
        recorder.stop();
      } else {
        cleanupTracks();
      }
    },
  };
}

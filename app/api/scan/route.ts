import type { ErrorResponse, ScanSubmitResponse } from "@/lib/contract";
import { submitExtract, submitParse } from "@/lib/sarvam/docai";
import { SarvamHttpError, statusForError } from "@/lib/sarvam/http";
import { checkScanRequest, consumeScanSlot, readScanFormData } from "@/lib/server/guard";

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export async function POST(request: Request): Promise<Response> {
  const guardFailure = checkScanRequest(request);
  if (guardFailure) {
    return Response.json({ code: guardFailure.code } satisfies ErrorResponse, { status: guardFailure.status });
  }

  const formResult = await readScanFormData(request);
  if ("failure" in formResult) {
    return Response.json({ code: formResult.failure.code } satisfies ErrorResponse, { status: formResult.failure.status });
  }
  const form = formResult.form;

  const images = form.getAll("image");
  const image = images[0];
  const mode = form.get("mode");
  if (images.length !== 1 || !(image instanceof File) || image.type !== "image/jpeg" || image.size === 0 || image.size > MAX_IMAGE_BYTES) {
    return Response.json({ code: "bad_image" } satisfies ErrorResponse, { status: 400 });
  }
  if (mode !== "extract" && mode !== "parse") {
    return Response.json({ code: "bad_image" } satisfies ErrorResponse, { status: 400 });
  }
  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();
  if (!idempotencyKey) return Response.json({ code: "upstream" } satisfies ErrorResponse, { status: 400 });
  if (!consumeScanSlot(request)) return Response.json({ code: "busy" } satisfies ErrorResponse, { status: 429 });

  try {
    const job = mode === "extract"
      ? await submitExtract(image, idempotencyKey)
      : await submitParse(image, idempotencyKey);
    const body: ScanSubmitResponse = { jobId: job.job_id, mode };
    return Response.json(body, { status: 202 });
  } catch (error) {
    if (error instanceof SarvamHttpError) {
      return Response.json({ code: error.code } satisfies ErrorResponse, { status: statusForError(error) });
    }
    return Response.json({ code: "upstream" } satisfies ErrorResponse, { status: 502 });
  }
}

// Lane: G — Renders the processed bill photo with normalized (0..1) red-pen bounding boxes.
"use client";

import type { Box } from "@/lib/contract";

export interface BillImageProps {
  imageSrc: string | null;
  boxes: Box[];
  isSample?: boolean;
  source?: "extract" | "parse_fallback";
  alt?: string;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function BillImage({
  imageSrc,
  boxes,
  isSample = false,
  source,
  alt = "Scanned electricity bill",
}: BillImageProps) {
  const validBoxes = boxes
    .map((box) => {
      const x1 = clamp01(box.x1);
      const y1 = clamp01(box.y1);
      const x2 = clamp01(box.x2);
      const y2 = clamp01(box.y2);
      return { x1, y1, x2, y2 };
    })
    .filter((box) => box.x2 > box.x1 && box.y2 > box.y1);

  return (
    <section className="audit-section" aria-labelledby="bill-image-heading">
      <div className="audit-section-head">
        <h2 id="bill-image-heading" className="mono-label">
          Bill Photo
        </h2>
        <div className="bill-image-badges">
          {isSample ? (
            <span className="audit-stamp" aria-label="Sample bill">
              SAMPLE BILL
            </span>
          ) : null}
          {source === "parse_fallback" ? (
            <span className="audit-stamp">TEXT FALLBACK</span>
          ) : null}
        </div>
      </div>

      {imageSrc ? (
        <figure className="bill-image-figure">
          <div className="bill-image-frame">
            <img src={imageSrc} alt={alt} className="bill-image-img" />
            {validBoxes.map((box, index) => (
              <div
                key={`${box.x1}-${box.y1}-${box.x2}-${box.y2}-${index}`}
                aria-hidden="true"
                className="bill-red-box"
                style={{
                  left: `${box.x1 * 100}%`,
                  top: `${box.y1 * 100}%`,
                  width: `${(box.x2 - box.x1) * 100}%`,
                  height: `${(box.y2 - box.y1) * 100}%`,
                }}
              />
            ))}
          </div>
          <figcaption className="bill-image-caption mono-label">
            {validBoxes.length > 0 ? (
              <span className="is-error">
                {validBoxes.length}{" "}
                {validBoxes.length === 1 ? "area circled" : "areas circled"} in
                red pen
              </span>
            ) : (
              <span>No boxed coordinates returned for this scan</span>
            )}
          </figcaption>
        </figure>
      ) : (
        <div className="bill-image-placeholder" role="note">
          <p className="mono-label">No bill preview image attached</p>
        </div>
      )}
    </section>
  );
}

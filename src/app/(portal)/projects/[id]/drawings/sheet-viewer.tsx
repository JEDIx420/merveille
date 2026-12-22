"use client";

import { StudioSelect } from "@/components/workspace/view-controls";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Columns2,
  Download,
  Minus,
  PanelRight,
  Plus,
  Scan,
} from "lucide-react";
import { Badge, Button, FilePreview } from "@/components/ui";
import styles from "./sheets.module.css";

interface Sheet {
  id: string;
  version_label: string;
  file_id: string;
  file_name?: string;
  mime_type?: string;
  status: string;
}

function isImage(sheet: Sheet) {
  return (
    sheet.mime_type?.startsWith("image/") ||
    (!sheet.mime_type && /\.(png|jpe?g|webp|gif)$/i.test(sheet.file_name || ""))
  );
}

function ImageSheet({
  sheet,
  zoom,
  scrollTo,
}: {
  sheet: Sheet;
  zoom: number;
  scrollTo: (source: HTMLDivElement) => void;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const pointer = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const previousZoom = useRef(zoom);
  const [failed, setFailed] = useState(false);
  const url = `/api/files/${encodeURIComponent(sheet.file_id)}/download`;
  const name = sheet.file_name || `Revision ${sheet.version_label}`;

  useLayoutEffect(() => {
    const el = pane.current;
    if (!el) return;
    const factor = zoom / previousZoom.current;
    previousZoom.current = zoom;
    // Retain the same point in the centre when changing magnification.
    el.scrollLeft =
      (el.scrollLeft + el.clientWidth / 2) * factor - el.clientWidth / 2;
    el.scrollTop =
      (el.scrollTop + el.clientHeight / 2) * factor - el.clientHeight / 2;
  }, [zoom]);

  return (
    <>
      <div className={styles.file}>
        <span>{name}</span>
        <a href={url} download>
          <Download size={15} aria-hidden="true" />
          Download
        </a>
      </div>
      {failed ? (
        <p className={styles.fallback} role="status">
          Preview unavailable. Try downloading this revision.
        </p>
      ) : (
        <div
          ref={pane}
          className={styles.pane}
          data-magnified={zoom > 100}
          role="region"
          aria-label={`Deliverable revision ${sheet.version_label} at ${zoom}%`}
          tabIndex={zoom > 100 ? 0 : undefined}
          onScroll={(event) => scrollTo(event.currentTarget)}
          onPointerDown={(event) => {
            if (
              zoom <= 100 ||
              event.pointerType === "touch" ||
              event.button !== 0
            )
              return;
            const el = event.currentTarget;
            pointer.current = {
              x: event.clientX,
              y: event.clientY,
              left: el.scrollLeft,
              top: el.scrollTop,
            };
            el.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = pointer.current;
            if (
              !start ||
              !event.currentTarget.hasPointerCapture(event.pointerId)
            )
              return;
            event.currentTarget.scrollLeft =
              start.left - (event.clientX - start.x);
            event.currentTarget.scrollTop =
              start.top - (event.clientY - start.y);
          }}
          onLostPointerCapture={() => {
            pointer.current = null;
          }}
        >
          <img
            alt={`Revision ${sheet.version_label} · ${name}`}
            draggable={false}
            src={`${url}?preview=true`}
            style={{ width: `${zoom}%`, height: `${zoom}%` }}
            onError={() => setFailed(true)}
          />
        </div>
      )}
    </>
  );
}

export default function SheetViewer({
  sheet,
  versions,
  currentId,
  children,
}: {
  sheet: Sheet;
  versions: Sheet[];
  currentId: string | null;
  children: ReactNode;
}) {
  const [compareId, setCompareId] = useState("");
  const [zoom, setZoom] = useState(100);
  const [showDetails, setShowDetails] = useState(true);
  const sheets = useRef<HTMLDivElement>(null);
  const options = versions.filter(
    (v) => v.id !== sheet.id && !["WITHDRAWN", "CANCELLED"].includes(v.status),
  );
  const other = options.find((v) => v.id === compareId);
  const previews = other ? [sheet, other] : [sheet];

  function syncImages(source: HTMLDivElement) {
    if (!other || !sheets.current) return;
    const target = Array.from(
      sheets.current.querySelectorAll<HTMLDivElement>("[data-magnified]"),
    ).find((element) => element !== source);
    if (!target) return;
    // Both panes have the same size, zoom and fit mode. Ignore reflected scroll events.
    if (Math.abs(target.scrollLeft - source.scrollLeft) > 1)
      target.scrollLeft = source.scrollLeft;
    if (Math.abs(target.scrollTop - source.scrollTop) > 1)
      target.scrollTop = source.scrollTop;
  }

  return (
    <div className={styles.viewer}>
      <div className={styles.tools}>
        {options.length > 0 && (
          <Button
            secondary
            aria-pressed={!!other}
            onClick={() => {
              setZoom(100);
              setShowDetails(!!other);
              setCompareId(
                other
                  ? ""
                  : (options.find((v) => v.id === currentId) || options[0]).id,
              );
            }}
          >
            <Columns2 size={16} aria-hidden="true" />
            {other ? "End comparison" : "Compare"}
          </Button>
        )}
        {other && (
          <StudioSelect
            aria-label="Compare with revision"
            value={other.id}
            onChange={(event) => {
              setZoom(100);
              setCompareId(event.target.value);
            }}
          >
            {options.map((v) => (
              <option value={v.id} key={v.id}>
                {v.version_label} ·{" "}
                {v.id === currentId
                  ? "Current release"
                  : v.status.replaceAll("_", " ").toLowerCase()}
              </option>
            ))}
          </StudioSelect>
        )}
        {previews.some(isImage) && (
          <div className={styles.zoom} role="group" aria-label="Image zoom">
            <button
              aria-label="Zoom out"
              disabled={zoom <= 100}
              onClick={() => setZoom(zoom - 25)}
            >
              <Minus size={15} aria-hidden="true" />
            </button>
            <output aria-live="polite">{zoom}%</output>
            <button
              aria-label="Zoom in"
              disabled={zoom >= 400}
              onClick={() => setZoom(zoom + 25)}
            >
              <Plus size={15} aria-hidden="true" />
            </button>
            <button onClick={() => setZoom(100)} aria-label="Fit to view">
              <Scan size={15} aria-hidden="true" />
              Fit
            </button>
          </div>
        )}
        <Button
          secondary
          className={styles.toggle}
          aria-expanded={showDetails}
          aria-controls="sheet-decisions"
          onClick={() => setShowDetails(!showDetails)}
        >
          <PanelRight size={16} aria-hidden="true" />
          {showDetails ? "Hide details" : "Show details"}
        </Button>
      </div>
      <div
        className={styles.workspace}
        data-details={showDetails}
        data-compare={!!other}
      >
        <div ref={sheets} className={styles.sheets}>
          {previews.map((v) => (
            <section key={v.id} className={styles.sheet}>
              <div className={styles.caption}>
                <strong>Revision {v.version_label}</strong>
                <Badge>
                  {v.id === currentId ? "CURRENT_RELEASE" : v.status}
                </Badge>
              </div>
              {isImage(v) ? (
                <ImageSheet sheet={v} zoom={zoom} scrollTo={syncImages} />
              ) : (
                <FilePreview
                  fileId={v.file_id}
                  name={v.file_name || `Deliverable ${v.version_label}`}
                  mimeType={v.mime_type}
                />
              )}
            </section>
          ))}
          {other && (
            <p className={styles.hint}>
              {previews.every(isImage)
                ? "Pan and zoom are linked. Check both sheet scales before comparing dimensions."
                : "Each document has its own preview controls."}
            </p>
          )}
        </div>
        <aside
          id="sheet-decisions"
          className={styles.decisions}
          hidden={!showDetails}
        >
          {children}
        </aside>
      </div>
    </div>
  );
}

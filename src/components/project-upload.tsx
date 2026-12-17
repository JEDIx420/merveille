"use client";
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button, ui, readResponse } from "@/components/ui";

export async function uploadProjectFile({
  projectId,
  selectedFile,
  fileClass,
  referenceType,
  isInternalOnly,
  settlementUpload = false,
  setUploadStatusText,
  setUploadProgress,
}: {
  projectId: string;
  selectedFile: File;
  fileClass: string;
  referenceType: string;
  isInternalOnly: boolean;
  settlementUpload?: boolean;
  setUploadStatusText: (value: string) => void;
  setUploadProgress: (value: number) => void;
}): Promise<string> {
  // 1. Init Session
  const initRes = await fetch("/api/files/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      fileName: selectedFile.name,
      mimeType: selectedFile.type || "application/octet-stream",
      sizeBytes: selectedFile.size,
      fileClass,
      referenceType,
      isInternalOnly: settlementUpload ? true : isInternalOnly,
      isSettlementEvidence: settlementUpload,
    }),
  });

  const initData: any = await readResponse(initRes);
  if (!initRes.ok)
    throw new Error(initData.error || "Failed to initialize upload");

  const { sessionId, chunkSize } = initData;
  const totalBytes = selectedFile.size;
  const CHUNK_SIZE = chunkSize || 8 * 1024 * 1024;
  const totalParts = Math.max(1, Math.ceil(totalBytes / CHUNK_SIZE));
  const parts: Array<{ partNumber: number; etag: string }> = [];

  // 2. Chunk and upload parts with bounded retry
  for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
    const start = (partNumber - 1) * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, totalBytes);
    const slice = selectedFile.slice(start, end);
    const chunkBuffer = await slice.arrayBuffer();

    setUploadStatusText(`Uploading chunk ${partNumber} of ${totalParts}...`);

    let partSuccess = false;
    let lastPartErr = "";

    // Bounded retry loop (up to 3 attempts)
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const partRes = await fetch(
          `/api/files/part?sessionId=${encodeURIComponent(sessionId)}&partNumber=${partNumber}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: chunkBuffer,
          },
        );

        const partData: any = await readResponse(partRes);
        if (!partRes.ok)
          throw new Error(partData.error || `Part ${partNumber} failed`);

        parts.push({ partNumber, etag: partData.etag });
        partSuccess = true;
        break;
      } catch (pErr: any) {
        lastPartErr = pErr.message;
        setUploadStatusText(
          `Part ${partNumber} failed, retrying online (attempt ${attempt}/3)...`,
        );
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    if (!partSuccess) {
      throw new Error(
        `Failed to upload chunk ${partNumber} after retries: ${lastPartErr}`,
      );
    }

    setUploadProgress(Math.round((partNumber / totalParts) * 100));
  }

  // 3. Complete Upload
  setUploadStatusText("Checking upload…");
  const completeRes = await fetch("/api/files/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, parts }),
  });

  const completeData: any = await readResponse(completeRes);
  if (!completeRes.ok)
    throw new Error(completeData.error || "Failed to finalize upload");

  if (!completeData.fileId)
    throw new Error(
      "Check Documents to confirm the upload before trying again.",
    );
  return completeData.fileId;
}

export function ProjectUpload({
  projectId,
  purpose,
  busy,
  setBusy,
  onReady,
}: {
  projectId: string;
  purpose: "drawing" | "permit";
  busy: boolean;
  setBusy: (value: boolean) => void;
  onReady: (id: string, name: string) => void;
}) {
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const drawing = purpose === "drawing";
  const chooser = useRef<HTMLInputElement>(null);
  async function upload(file: File) {
    setError("");
    setBusy(true);
    setStatus("Preparing file…");
    setProgress(0);
    try {
      const fileClass = /\.pdf$/i.test(file.name)
        ? "PDF"
        : /\.(dwg|dxf|rvt)$/i.test(file.name)
          ? "CAD"
          : file.type.startsWith("image/")
            ? "IMAGE"
            : "DOCUMENT";
      const id = await uploadProjectFile({
        projectId,
        selectedFile: file,
        fileClass,
        referenceType: drawing ? "DRAWING" : "GENERAL",
        isInternalOnly: !drawing,
        setUploadStatusText: setStatus,
        setUploadProgress: setProgress,
      });
      onReady(id, file.name);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Upload interrupted. Check Documents before retrying.",
      );
    } finally {
      setStatus("");
      setBusy(false);
    }
  }
  return (
    <div aria-busy={!!status}>
      <Button
        type="button"
        secondary
        disabled={busy}
        onClick={() => chooser.current?.click()}
      >
        <Upload size={16} aria-hidden />
        {drawing ? "Upload drawing" : "Upload permit or certificate"}
      </Button>
      <p className={ui.meta} style={{ marginTop: 6 }}>
        {drawing
          ? "Files go to Documents. Clients see only released revisions."
          : "This file stays internal, even when the status is shared."}
      </p>
      <input
        ref={chooser}
        type="file"
        hidden
        style={{ display: "none" }}
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />

      {status && (
        <p role="status">
          {status} · {progress}%
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

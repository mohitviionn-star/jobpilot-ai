"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, FileText, UploadCloud } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { processResume } from "@/lib/actions/profile";
import type { ResumeRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACCEPT = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};

const PARSE_MESSAGES = [
  "Uploading securely…",
  "Reading your resume…",
  "Finding your experience…",
  "Picking out your skills…",
  "Organising education & projects…",
  "Almost there…",
];

type Phase = "idle" | "working" | "error";

/**
 * Drag & drop resume upload.
 * 1. Uploads the file straight from the browser to the user's private Storage folder
 * 2. Asks the server to parse it with AI (processResume server action)
 */
export function ResumeUploader({ userId, onParsed }: { userId: string; onParsed: (resume: ResumeRow) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState("");
  const [msgIdx, setMsgIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (phase !== "working") return;
    setMsgIdx(0);
    const t = setInterval(() => setMsgIdx((i) => Math.min(i + 1, PARSE_MESSAGES.length - 1)), 3500);
    return () => clearInterval(t);
  }, [phase]);

  async function handleFile(file: File) {
    setError(null);
    if (!(file.type in ACCEPT)) return fail("Please upload a PDF or DOCX file.");
    if (file.size > 10 * 1024 * 1024) return fail("File is larger than 10 MB.");

    setFileName(file.name);
    setPhase("working");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${userId}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("resumes").upload(storagePath, file, { contentType: file.type });
    if (uploadError) return fail(uploadError.message);

    const res = await processResume({ storagePath, fileName: file.name, mimeType: file.type, size: file.size });
    if (!res.ok || !res.data) return fail(res.ok ? "Unexpected error" : res.error);
    setPhase("idle");
    onParsed(res.data);
  }

  function fail(message: string) {
    setError(message);
    setPhase("error");
  }

  return (
    <div>
      <AnimatePresence mode="wait">
        {phase === "working" ? (
          <motion.div
            key="working"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            className="relative overflow-hidden rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-violet-50 p-10 text-center"
          >
            {/* scanning document illustration */}
            <div className="relative mx-auto h-36 w-28 rounded-xl border border-brand-200 bg-white p-3 shadow-lg">
              {Array.from({ length: 8 }).map((_, i) => (
                <motion.div
                  key={i}
                  className="mb-2 h-1.5 rounded-full bg-brand-100"
                  style={{ width: `${55 + ((i * 37) % 45)}%` }}
                  animate={{ backgroundColor: ["#e0e7ff", "#a5b4fc", "#e0e7ff"] }}
                  transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.15 }}
                />
              ))}
              <motion.div
                className="absolute inset-x-0 h-8 bg-gradient-to-b from-transparent via-brand-400/40 to-transparent"
                animate={{ top: ["-10%", "90%", "-10%"] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              />
            </div>
            <p className="mt-6 truncate text-sm text-muted">{fileName}</p>
            <AnimatePresence mode="wait">
              <motion.p
                key={msgIdx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="mt-1 font-semibold text-brand-800"
              >
                {PARSE_MESSAGES[msgIdx]}
              </motion.p>
            </AnimatePresence>
            <p className="mt-2 text-xs text-muted">This usually takes 15–40 seconds.</p>
          </motion.div>
        ) : (
          <motion.button
            key="drop"
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, scale: dragging ? 1.02 : 1 }}
            exit={{ opacity: 0 }}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFile(file);
            }}
            className={cn(
              "group flex w-full cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed p-10 text-center transition-colors",
              dragging ? "border-brand-500 bg-brand-50" : "border-line bg-white hover:border-brand-300 hover:bg-brand-50/40",
            )}
          >
            <motion.span
              animate={dragging ? { y: -6, scale: 1.1 } : { y: 0, scale: 1 }}
              className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-lg shadow-brand-600/30"
            >
              <UploadCloud className="size-8 transition-transform group-hover:-translate-y-0.5" />
            </motion.span>
            <span className="mt-4 text-base font-semibold">{dragging ? "Drop it!" : "Drop your resume here, or click to browse"}</span>
            <span className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <FileText className="size-4" /> PDF or DOCX, up to 10 MB
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <input
        ref={inputRef}
        type="file"
        accept={Object.values(ACCEPT).join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />

      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

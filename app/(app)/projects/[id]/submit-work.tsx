"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition, type DragEvent } from "react";
import { unstable_rethrow } from "next/navigation";
import { submitWork } from "@/app/actions";
import { acceptedFiles, checkFile, isLink, linkError, proofPath } from "@/lib/proof";
import { createClient } from "@/lib/supabase/client";
import { CloseIcon, FileIcon, LinkIcon, UploadIcon } from "@/components/icons";
import { useNotice } from "@/components/notice";
import { buttonPrimary, buttonSmall, buttonText, errorText, hint, input, label, sectionHeading } from "@/components/ui";
import type { Task } from "./tasks";

const maxItems = 10;

type Item = {
  key: string;
  name: string; // the link itself for a link
  file?: File;
  path?: string; // set once the file is uploaded
  progress?: number; // 0 to 100 while uploading
  error?: string;
  canRetry?: boolean;
};

type Props = { projectId: string; taskId: string; title: string; status: Task["status"] };

// The button on your own task and the window where you add files and links.
// Files upload as soon as they're chosen. The group sees them only after submitting.
export function SubmitWork({ projectId, taskId, title, status }: Props) {
  const say = useNotice();
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const uploads = useRef(new Map<string, XMLHttpRequest>());
  const [items, setItems] = useState<Item[]>([]);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const uploading = items.some((item) => item.progress !== undefined);

  function clear() {
    setItems([]);
    setLink("");
    setError("");
  }

  // Next.js keeps the page hidden after you leave it, so start over then.
  useLayoutEffect(() => {
    const window = dialog.current;
    const running = uploads.current;
    return () => {
      window?.close();
      running.forEach((request) => request.abort());
      running.clear();
      clear();
    };
  }, []);

  const change = (key: string, changes: Partial<Item>) =>
    setItems((all) => all.map((item) => (item.key === key ? { ...item, ...changes } : item)));

  // Sent by hand because supabase-js can't say how far an upload is.
  async function upload(key: string, file: File, contentType: string) {
    const path = proofPath(projectId, taskId, file.name);
    const request = new XMLHttpRequest();
    uploads.current.set(key, request);
    let timer: ReturnType<typeof setTimeout>;
    const stop = (message: string) => {
      clearTimeout(timer);
      uploads.current.delete(key);
      change(key, { progress: undefined, error: message, canRetry: true });
    };
    const lost = () => stop("Upload stopped. Check your internet.");
    // A lost connection doesn't always give an error, so 20 seconds without progress counts too.
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (uploads.current.get(key) !== request) return;
        request.abort();
        lost();
      }, 20_000);
    };
    request.upload.onprogress = (event) => {
      watch();
      change(key, { progress: Math.floor((event.loaded / event.total) * 100) });
    };
    request.onabort = () => clearTimeout(timer);
    request.onerror = lost;
    request.onload = () => {
      if (request.status !== 200) return stop("This file couldn't be uploaded.");
      clearTimeout(timer);
      uploads.current.delete(key);
      change(key, { progress: undefined, path });
    };

    const { data } = await createClient().auth.getSession();
    if (uploads.current.get(key) !== request) return; // removed in the meantime
    request.open("POST", `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/proof/${encodeURI(path)}`);
    request.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    request.setRequestHeader("Authorization", `Bearer ${data.session?.access_token}`);
    request.setRequestHeader("Content-Type", contentType);
    request.send(file);
    watch();
  }

  function addFiles(files: File[]) {
    const room = maxItems - items.length;
    setError(files.length > room ? `You can add up to ${maxItems} files and links.` : "");
    const added = files.slice(0, room).map((file) => ({ key: crypto.getRandomValues(new Uint32Array(2)).join("-"), file }));
    const checked = added.map(({ key, file }) => ({ key, file, result: checkFile(file) }));
    setItems((all) => [
      ...all,
      ...checked.map(({ key, file, result }) => ({
        key,
        file,
        name: file.name,
        ...(result.ok ? { progress: 0 } : { error: result.error }),
      })),
    ]);
    for (const { key, file, result } of checked) if (result.ok) upload(key, file, result.contentType);
  }

  // Gives back the new list, or null when the link can't be added.
  function addLink(): Item[] | null {
    const url = link.trim();
    if (!isLink(url)) {
      setError(linkError);
      return null;
    }
    if (items.length >= maxItems) {
      setError(`You can add up to ${maxItems} files and links.`);
      return null;
    }
    const all = [...items, { key: crypto.getRandomValues(new Uint32Array(2)).join("-"), name: url }];
    setItems(all);
    setLink("");
    setError("");
    return all;
  }

  function remove(key: string) {
    uploads.current.get(key)?.abort();
    uploads.current.delete(key);
    setItems((all) => all.filter((item) => item.key !== key));
    setError("");
  }

  function retry({ key, file }: Item) {
    if (!file) return;
    const result = checkFile(file);
    if (!result.ok) return;
    change(key, { progress: 0, error: undefined, canRetry: undefined });
    upload(key, file, result.contentType);
  }

  function submit() {
    // A link that was typed but not added yet still counts.
    const all = link.trim() ? addLink() : items;
    if (!all) return;
    if (all.length === 0) return setError("Add a file or a link first.");
    if (all.some((item) => item.error)) return setError("Remove the files marked in red, or try them again.");

    const formData = new FormData();
    formData.set("task_id", taskId);
    formData.set(
      "items",
      JSON.stringify(
        all.map((item) =>
          item.path ? { kind: "file", storage_path: item.path } : { kind: "link", url: item.name },
        ),
      ),
    );
    setError("");
    startTransition(async () => {
      let problem: string;
      try {
        problem = await submitWork("", formData);
      } catch (thrown) {
        unstable_rethrow(thrown); // Next.js uses errors for redirects
        problem = "We couldn't reach Duety. Check your internet and try again.";
      }
      if (problem) return setError(problem);
      dialog.current?.close();
      clear();
      say(`Work submitted for "${title}".`);
    });
  }

  function onDrag(event: DragEvent) {
    event.preventDefault(); // or the browser would open the file instead
    setDragging(event.type === "dragover");
    if (event.type === "drop" && !pending) addFiles([...event.dataTransfer.files]);
  }

  const isNewVersion = status === "submitted" || status === "changes_requested";
  const heading = isNewVersion ? "Submit a new version" : "Submit your work";

  return (
    <>
      {status !== "approved" && (
        <button type="button" className={buttonSmall} onClick={() => dialog.current?.showModal()}>
          {isNewVersion ? "Submit a new version" : "Submit work"}
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={headingId}
        onDragOver={onDrag}
        onDragLeave={onDrag}
        onDrop={onDrag}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-card border border-line bg-card p-5 text-ink transition-opacity duration-150 backdrop:bg-black/50 sm:p-6 starting:open:opacity-0"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={headingId} className={sectionHeading}>
              {heading}
            </h2>
            <p className={`${hint} break-words`}>{title}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
            className="-mt-2 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control transition-colors duration-150 hover:bg-soft"
          >
            <CloseIcon />
          </button>
        </div>

        {status === "submitted" && (
          <p className="mt-4 rounded-2xl border border-gold/40 bg-gold-pale px-4 py-3 text-sm text-gold-ink">
            This replaces the work waiting for approval. Everyone reviews it again, and the 24 hours start over.
          </p>
        )}

        <label
          className={`mt-4 flex cursor-pointer flex-col items-center gap-1 rounded-control border border-dashed px-4 py-5 text-center text-sm transition-colors duration-150 hover:border-ink hover:bg-side has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${
            dragging ? "border-ink bg-soft" : "border-field"
          }`}
        >
          <UploadIcon />
          <span className="font-medium">
            Choose files<span className="hidden sm:inline"> or drop them here</span>
          </span>
          <span className="text-muted">Photos, PDF, Office, text or audio. Up to 10 MB each.</span>
          <input
            type="file"
            multiple
            accept={acceptedFiles}
            disabled={pending}
            className="sr-only"
            onChange={(event) => {
              addFiles([...(event.target.files ?? [])]);
              event.target.value = ""; // so the same file can be chosen again
            }}
          />
        </label>

        <form
          noValidate
          className="mt-4 flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            addLink();
          }}
        >
          <label className="min-w-0 flex-1">
            <span className={label}>Link</span>
            <input
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://"
              autoComplete="off"
              disabled={pending}
              className={input}
            />
          </label>
          <button type="submit" className={buttonSmall} disabled={pending}>
            Add link
          </button>
        </form>

        {items.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
            {items.map((item) => (
              <li key={item.key} className="flex items-center gap-3 py-2">
                {item.file ? <FileIcon /> : <LinkIcon />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.name}</p>
                  {item.error ? (
                    <p role="alert" className="text-danger">
                      {item.error}
                    </p>
                  ) : (
                    item.file && (
                      <p className="text-muted">
                        {item.progress === undefined ? fileSize(item.file.size) : `Uploading ${item.progress}%`}
                      </p>
                    )
                  )}
                  {item.progress !== undefined && (
                    <div
                      role="progressbar"
                      aria-label={`Uploading ${item.name}`}
                      aria-valuenow={item.progress}
                      className="mt-1 h-1 overflow-hidden rounded-full bg-soft"
                    >
                      <div
                        className="h-full bg-main transition-[width] duration-150"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </div>
                {item.canRetry && (
                  <button type="button" className={`${buttonText} shrink-0`} onClick={() => retry(item)}>
                    Try again
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  disabled={pending}
                  onClick={() => remove(item.key)}
                  className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control transition-colors duration-150 hover:bg-soft"
                >
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          className={`${buttonPrimary} mt-5`}
          disabled={pending || uploading}
          onClick={submit}
        >
          {pending ? "Submitting…" : uploading ? "Uploading…" : "Submit work"}
        </button>
        {error && (
          <p role="alert" className={`${errorText} mt-2`}>
            {error}
          </p>
        )}
      </dialog>
    </>
  );
}

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

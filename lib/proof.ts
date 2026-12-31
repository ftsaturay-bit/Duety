// Proof files and links. Used in the browser before uploading and on the server.

// The extension decides the type, because browsers report HEIC and Office files
// differently or not at all. Each type is one the storage bucket accepts.
const contentTypes: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
};
// For the file picker.
export const acceptedFiles = Object.keys(contentTypes).map((ext) => `.${ext}`).join(",");
const videos = ["mp4", "mov", "m4v", "webm", "mkv", "avi", "wmv", "3gp"];
const maxBytes = 10 * 1024 * 1024; // the bucket's limit

const extension = (name: string) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? "";

// Checks a chosen file. Upload file.slice(0, file.size, contentType): Supabase
// ignores its own contentType option for files and sends the browser's type.
export function checkFile(file: { name: string; type: string; size: number }) {
  const no = (error: string) => ({ ok: false as const, error });
  const ext = extension(file.name);

  if (!Object.hasOwn(contentTypes, ext)) {
    return videos.includes(ext) || file.type.startsWith("video/")
      ? no("Videos can't be uploaded. Put it online, for example on Google Drive, and add the link instead.")
      : no("This type of file can't be uploaded. Use a photo (JPG, PNG, WebP or HEIC), PDF, Word, PowerPoint, Excel, plain text (TXT) or audio (MP3, M4A or WAV) file.");
  }
  if (file.size === 0) return no("This file is empty. Choose another one.");
  if (file.size > maxBytes) return no("This file is over 10 MB. Make it smaller, or add a link to it instead.");
  return { ok: true as const, contentType: contentTypes[ext] };
}

// Where to store a file: <project_id>/<task_id>/<16 random characters>-<name>.
// Storage refuses most characters outside plain English letters and digits.
export function proofPath(projectId: string, taskId: string, name: string): string {
  const ext = extension(name);
  const stem = name
    .slice(0, ext ? -ext.length - 1 : undefined)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // é becomes e
    .replace(/[^\w ().-]+/g, "-")
    .replace(/^[ .-]+/, "")
    .slice(0, 100)
    .replace(/[ .-]+$/, "");
  // Not crypto.randomUUID: browsers have it only on https and localhost.
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${projectId}/${taskId}/${id}-${stem || "file"}.${ext}`;
}

// The name to show for a stored file.
export function proofName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).replace(/^[0-9a-f]{16}-/, "");
}

// Images and PDFs open in the browser, the rest downloads. HEIC too: only Safari shows it.
export function opensInBrowser(path: string): boolean {
  return ["jpg", "jpeg", "png", "webp", "pdf"].includes(extension(path));
}

export const linkError = "Enter a link that starts with http:// or https://, up to 2,000 characters.";

export type Proof = {
  id: string;
  task_id: string;
  kind: "file" | "link";
  storage_path: string | null;
  url: string | null;
  created_at: string;
};

// One work_submitted row of the log. The deadline is the one at that moment.
export type Submission = { task_id: string; actor_id: string; occurred_at: string; deadline: string };

// Everything submitted for a task, latest version first. The proof of one
// version was saved with exactly the time of its row in the log.
export function proofVersions(taskId: string, submissions: Submission[], proof: Proof[]) {
  return submissions
    .filter((row) => row.task_id === taskId)
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .map((row) => ({
      at: row.occurred_at,
      by: row.actor_id,
      late: Date.parse(row.occurred_at) > Date.parse(row.deadline),
      items: proof.filter((item) => item.task_id === taskId && item.created_at === row.occurred_at),
    }));
}

// The same check as submit_work in the database, which also trims the link.
export function isLink(value: string): boolean {
  const link = value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  return /^https?:\/\/[^\s/?#]\S*$/i.test(link) && [...value].length <= 2000;
}

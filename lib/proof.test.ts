import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkFile, isLink, opensInBrowser, proofName, proofPath, proofVersions } from "./proof";

const sql = readFileSync("supabase/migrations/20261231000000_proof_and_votes.sql", "utf8");

describe("checkFile", () => {
  const file = (name: string, type = "", size = 1000) => checkFile({ name, type, size });

  it("takes the type from the extension, not from the browser", () => {
    expect(file("IMG_1.HEIC", "image/heif")).toEqual({ ok: true, contentType: "image/heic" });
    expect(file("voice.m4a", "video/mp4")).toEqual({ ok: true, contentType: "audio/mp4" });
    expect(file("notes.txt")).toEqual({ ok: true, contentType: "text/plain" });
  });

  it("uses only types the bucket accepts", () => {
    const names = "jpg jpeg png webp heic pdf doc docx ppt pptx xls xlsx txt mp3 m4a wav".split(" ");
    for (const name of names) {
      const result = file(`a.${name}`);
      expect(result.ok && sql.includes(`'${result.contentType}'`), name).toBe(true);
    }
  });

  it("points people with a video to a link", () => {
    for (const video of [file("clip.MOV"), file("clip", "video/mp4")]) {
      expect(video).toMatchObject({ ok: false, error: expect.stringContaining("link") });
    }
  });

  it("refuses other types", () => {
    for (const name of ["a.zip", "a.svg", "a.html", "photo.jpg.exe", "pdf", "a.constructor", "a."]) {
      expect(file(name).ok, name).toBe(false);
    }
  });

  it("refuses empty files and files over 10 MB", () => {
    expect(file("a.pdf", "", 0).ok).toBe(false);
    expect(file("a.pdf", "", 10485760).ok).toBe(true);
    expect(file("a.pdf", "", 10485761).ok).toBe(false);
  });
});

describe("proofPath and proofName", () => {
  it("keeps a readable name and drops what storage refuses", () => {
    for (const [name, shown] of [
      ["Final report (2).PDF", "Final report (2).pdf"],
      ["Résumé ng Piña.docx", "Resume ng Pina.docx"],
      ["../../etc/pass\\wd.txt", "etc-pass-wd.txt"],
      ["..hidden.png", "hidden.png"],
      [".pdf", "file.pdf"],
      ["🎬 poster 🎉.jpg", "poster.jpg"],
      ["作文.pdf", "file.pdf"],
      ["0123456789abcdef-a.pdf", "0123456789abcdef-a.pdf"],
      [`${"a".repeat(300)}.pdf`, `${"a".repeat(100)}.pdf`],
    ]) {
      const path = proofPath("p", "t", name);
      expect(path).toMatch(/^p\/t\/[0-9a-f]{16}-[\w ().-]+$/);
      expect(proofName(path)).toBe(shown);
    }
  });

  it("gives two files with the same name different paths", () => {
    expect(proofPath("p", "t", "a.pdf")).not.toBe(proofPath("p", "t", "a.pdf"));
  });
});

it("opensInBrowser is only for PDFs and images every browser shows", () => {
  expect(["p/t/a.jpg", "p/t/a.pdf"].every(opensInBrowser)).toBe(true);
  expect(["p/t/a.heic", "p/t/a.docx", "p/t/a.txt", "p/t/a.pdf.html"].some(opensInBrowser)).toBe(false);
});

it("isLink allows only web links of up to 2000 characters", () => {
  const long = (length: number) => "https://a.co/".padEnd(length, "a");
  for (const link of ["https://a.co", " HTTP://a.co/b?c#d\n", long(2000)]) {
    expect(isLink(link), link).toBe(true);
  }
  for (const link of ["", "a.co", "javascript:alert(1)", "https://", "https:///a", "https://a b", "x https://a.co", long(2001)]) {
    expect(isLink(link), link).toBe(false);
  }
});

describe("proofVersions", () => {
  const first = "2026-12-30T10:00:00.123456+00:00";
  const second = "2026-12-31T10:00:00.123456+00:00";
  const deadline = "2026-12-31T00:00:00+00:00";
  const link = (id: string, task_id: string, created_at: string) => ({
    id, task_id, created_at, kind: "link" as const, storage_path: null, url: "https://a.b",
  });

  it("groups a task's proof by version, latest first, and marks the late ones", () => {
    const versions = proofVersions(
      "t1",
      [
        { task_id: "t1", actor_id: "ben", occurred_at: first, deadline },
        { task_id: "t2", actor_id: "ana", occurred_at: first, deadline },
        { task_id: "t1", actor_id: "ben", occurred_at: second, deadline },
      ],
      [link("a", "t1", first), link("b", "t2", first), link("c", "t1", second)],
    );
    expect(versions.map((v) => [v.at, v.late, v.items.map((item) => item.id)])).toEqual([
      [second, true, ["c"]],
      [first, false, ["a"]],
    ]);
  });
});

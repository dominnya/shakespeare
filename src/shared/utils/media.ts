import type { MediaKind } from "../types/api";

export function getMediaKind(mimetype: string): MediaKind {
  const [category] = mimetype.split("/");
  if (category === "image" || category === "video" || category === "audio")
    return category;
  if (category === "text" || isTextLike(mimetype)) return "text";
  return "other";
}

/** Structured text formats that don't use the `text/` category. */
export function isTextLike(mimetype: string): boolean {
  return /^application\/(json|xml|javascript|x-sh|x-yaml|yaml|toml|sql)$|\+(json|xml)$/.test(
    mimetype,
  );
}

const units = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** Length of a video or audio file, e.g. `0:42` or `1:02:03`. */
export function formatDuration(seconds: number): string {
  const total = Math.max(Math.round(seconds), 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

/** Icon family for a file card. */
export type FileCategory =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "archive"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "code"
  | "text"
  | "file";

const byExtension: Record<string, [FileCategory, string]> = {
  pdf: ["pdf", "PDF document"],
  zip: ["archive", "ZIP archive"],
  rar: ["archive", "RAR archive"],
  "7z": ["archive", "7-Zip archive"],
  tar: ["archive", "TAR archive"],
  gz: ["archive", "GZip archive"],
  tgz: ["archive", "GZip archive"],
  bz2: ["archive", "BZip2 archive"],
  xz: ["archive", "XZ archive"],
  doc: ["document", "Word document"],
  docx: ["document", "Word document"],
  odt: ["document", "OpenDocument text"],
  rtf: ["document", "Rich text document"],
  pages: ["document", "Pages document"],
  xls: ["spreadsheet", "Excel spreadsheet"],
  xlsx: ["spreadsheet", "Excel spreadsheet"],
  ods: ["spreadsheet", "OpenDocument spreadsheet"],
  numbers: ["spreadsheet", "Numbers spreadsheet"],
  csv: ["spreadsheet", "CSV table"],
  ppt: ["presentation", "PowerPoint presentation"],
  pptx: ["presentation", "PowerPoint presentation"],
  odp: ["presentation", "OpenDocument presentation"],
  key: ["presentation", "Keynote presentation"],
  exe: ["file", "Windows program"],
  msi: ["file", "Windows installer"],
  dmg: ["file", "macOS disk image"],
  iso: ["file", "Disk image"],
  apk: ["file", "Android app"],
  json: ["code", "JSON file"],
  xml: ["code", "XML file"],
  yaml: ["code", "YAML file"],
  yml: ["code", "YAML file"],
  toml: ["code", "TOML file"],
  js: ["code", "JavaScript file"],
  ts: ["code", "TypeScript file"],
  py: ["code", "Python file"],
  sh: ["code", "Shell script"],
  sql: ["code", "SQL file"],
  html: ["code", "HTML file"],
  css: ["code", "CSS file"],
  md: ["text", "Markdown file"],
  txt: ["text", "Text file"],
  log: ["text", "Log file"],
};

/**
 * Human-readable kind of file, e.g. "PNG image" or "Excel spreadsheet",
 * used instead of long MIME types like
 * `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
 */
export function describeFile(
  mimetype: string,
  extension: string,
): { category: FileCategory; label: string } {
  const known = byExtension[extension.toLowerCase()];
  if (known) return { category: known[0], label: known[1] };

  const kind = getMediaKind(mimetype);
  const subtype = (mimetype.split("/")[1] ?? "").replace(/^x-/, "");
  const format = (extension || subtype.split(/[.+;]/)[0] || "").toUpperCase();

  if (kind === "image" || kind === "video" || kind === "audio")
    return {
      category: kind,
      label:
        format && format.length <= 5 ? `${format} ${kind}` : capitalize(kind),
    };
  if (kind === "text")
    return { category: "text", label: format ? `${format} file` : "Text file" };

  return {
    category: "file",
    label: extension ? `${extension.toUpperCase()} file` : "File",
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Name an upload is presented under publicly: slug plus extension. */
export function publicFileName(filename: string, extension: string): string {
  return extension ? `${filename}.${extension}` : filename;
}

/**
 * Aspect ratio (width / height) media previews are shown at: very tall or
 * very wide images are cropped so grids stay balanced.
 */
export function previewAspect(width: number, height: number): number {
  return Math.min(Math.max(width / height, 0.5), 3);
}

/** Saves a raw upload as `name` through the browser's download flow. */
export function downloadUpload(raw: string, name: string) {
  const link = document.createElement("a");
  link.href = `${raw}?download`;
  link.download = name;
  link.click();
}

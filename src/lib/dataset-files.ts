export function fileError(name: string): string | null {
  return /\.(csv|xlsx|json)$/i.test(name) ? null : 'Please choose a CSV, XLSX or JSON file.';
}

import { useEffect, useState } from "react";
import { previewLocalFile, type LocalPreview } from "@/lib/dataset-file-preview";

/** Shows the first rows of a selected file before upload (CSV/JSON/Excel). */
export function FilePreview({ file }: { file: File | null }) {
  const [preview, setPreview] = useState<LocalPreview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPreview(null);
    setFailed(false);
    if (!file) return;
    let cancelled = false;
    previewLocalFile(file)
      .then((p) => {
        if (!cancelled) {
          setPreview(p);
          setFailed(!p);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  if (!file) return null;
  if (failed)
    return (
      <p className="dataset-preview-note">
        Preview isn’t available for this file type — the backend will show rows after upload.
      </p>
    );
  if (!preview) return null;

  return (
    <div className="dataset-file-preview">
      <p className="dataset-preview-note">
        Local preview — first {preview.rows.length} of {preview.totalRows ?? "?"} rows. Final
        preview is available after upload.
      </p>
      <div className="result-table-wrap">
        <table className="result-table dataset-preview">
          <thead>
            <tr>
              {preview.columns.map((c, i) => (
                <th key={i}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>
                    <div className="dataset-cell">{cell ?? "—"}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

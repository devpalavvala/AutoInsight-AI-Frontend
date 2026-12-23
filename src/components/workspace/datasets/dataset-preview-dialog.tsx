import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cellText, previewDataset, type DatasetRow } from "@/lib/api/datasets";
import { EndpointError } from "../analysis/result-view";

/**
 * Quick-look panel for a stored dataset — fetches the backend preview
 * endpoint and renders rows as a table (CSV/XLSX) or raw JSON.
 */
export function DatasetPreviewDialog({
  dataset,
  open,
  onOpenChange,
}: {
  dataset: DatasetRow | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const query = useQuery({
    queryKey: ["dataset-preview", dataset?.id],
    enabled: open && !!dataset?.id,
    staleTime: 60 * 1000,
    retry: 1,
    queryFn: () => previewDataset(dataset!.id),
  });

  const preview = query.data;
  const isJson =
    String(dataset?.file_type ?? "").toLowerCase() === "json" ||
    String(dataset?.filename ?? "")
      .toLowerCase()
      .endsWith(".json");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="dataset-preview-dialog">
        <DialogHeader>
          <DialogTitle className="dataset-preview-title">
            <FileSpreadsheet size={18} /> {dataset?.filename || "Dataset preview"}
          </DialogTitle>
          <DialogDescription>
            {preview
              ? `First ${preview.preview.length} of ${preview.rows ?? "?"} rows`
              : "Loading preview…"}
          </DialogDescription>
        </DialogHeader>

        <div className="dataset-preview-body">
          {query.isPending && (
            <p className="result-note">
              <Loader2 size={13} className="spin" /> Loading preview…
            </p>
          )}
          {query.isError && <EndpointError error={query.error} />}
          {preview &&
            (isJson ? (
              <>
                <p className="dataset-preview-note">
                  JSON preview — first {preview.preview.length} of {preview.rows ?? "?"} records.
                </p>
                <pre className="dataset-json-preview">
                  {JSON.stringify(preview.preview, null, 2)}
                </pre>
              </>
            ) : (
              <>
                <p className="dataset-preview-note">
                  Showing {preview.preview.length} of {preview.rows ?? "?"} rows.
                </p>
                <div className="result-table-wrap dataset-preview-table">
                  <table className="result-table dataset-preview">
                    <thead>
                      <tr>
                        <th>#</th>
                        {preview.column_names.map((column, i) => (
                          <th key={i}>{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.preview.map((row, index) => (
                        <tr key={index}>
                          <th scope="row">{index + 1}</th>
                          {preview.column_names.map((column, i) => (
                            <td key={i}>
                              <div className="dataset-cell">
                                {cellText(Object.hasOwn(row, column) ? row[column] : null)}
                              </div>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

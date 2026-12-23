import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  CloudUpload,
  Database,
  Eye,
  FileSpreadsheet,
  Info,
  PlugZap,
  RefreshCw,
  Search,
  UploadCloud,
  X,
} from "lucide-react";
import { getApiConfig } from "@/lib/api/client";
import { useBackend } from "@/lib/api/use-backend";
import { ConnectDialog } from "../connect-dialog";
import { AuthButton } from "../auth-button";
import { PageTitle } from "../tool-pages";
import { FilePreview } from "./file-preview";
import { DatasetPreviewDialog } from "./dataset-preview-dialog";
import type { DatasetRow } from "@/lib/api/datasets";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  filterDatasets,
  formatBytes,
  formatDate,
  listDatasets,
  uploadDataset,
  validateDatasetFile,
} from "@/lib/api/datasets";
import { useRefreshOnActivate } from "../use-activate-refresh";

export function DatasetsPage() {
  const backend = useBackend();
  const { configured } = backend;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useRefreshOnActivate("/datasets", ["dataset-library"]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [connectOpen, setConnectOpen] = useState(() => !getApiConfig().token);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState<"newest" | "name" | "size">("newest");
  const [previewRow, setPreviewRow] = useState<DatasetRow | null>(null);

  const listQuery = useQuery({
    queryKey: ["dataset-library"],
    enabled: configured,
    staleTime: 30 * 1000,
    retry: 1,
    queryFn: listDatasets,
  });

  const uploadMutation = useMutation({
    mutationFn: (f: File) => uploadDataset(f),
    onSuccess: ({ id }) => {
      setFile(null);
      setUploadError("");
      queryClient.invalidateQueries({ queryKey: ["dataset-library"] });
      queryClient.invalidateQueries({ queryKey: ["datasets"] });
      navigate({ to: "/datasets/$datasetId", params: { datasetId: id } });
    },
    onError: (e) =>
      setUploadError(
        `${e instanceof Error ? e.message : "Upload failed."} Refresh the dataset list before retrying if the connection was interrupted.`,
      ),
  });

  const rows = listQuery.data ?? [];
  const filtered = filterDatasets(rows, search, type, sort);

  function choose(files: FileList | null) {
    if (uploadMutation.isPending || !files || files.length !== 1) {
      if (files && files.length > 1) setUploadError("Select one dataset at a time.");
      return;
    }
    setUploadError("");
    try {
      setFile(validateDatasetFile(files[0] as File));
    } catch (e) {
      setFile(null);
      setUploadError(e instanceof Error ? e.message : "Invalid file.");
    }
  }

  return (
    <>
      <PageTitle
        label="MODULE 29 · DATASET MANAGEMENT"
        title="Datasets"
        description="Upload, organize and inspect your datasets."
      >
        <div className="heading-actions">
          <button
            className="secondary-button"
            onClick={() => listQuery.refetch()}
            disabled={!configured || listQuery.isFetching}
          >
            <RefreshCw size={16} className={listQuery.isFetching ? "spin" : ""} /> Refresh
          </button>
          <AuthButton onSignIn={() => setConnectOpen(true)} />
        </div>
      </PageTitle>

      {!configured && (
        <div className="connection-strip">
          <span>
            <PlugZap size={17} />
            <strong>Not signed in.</strong> Sign in to manage datasets.
          </span>
          <button className="secondary-button" onClick={() => setConnectOpen(true)}>
            Sign in <ArrowRight size={15} />
          </button>
        </div>
      )}

      <section className="panel endpoint-card">
        <header className="endpoint-head">
          <div>
            <span className="method-badge">UPLOAD</span>
            <h3 className="endpoint-title">Upload dataset</h3>
          </div>
          <span className="viz-source">CSV, Excel (.xlsx) or JSON · up to 25 MB</span>
        </header>
        <div className="endpoint-body">
          <div
            className={`dataset-drop ${dragging ? "dataset-drop-active" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploadMutation.isPending) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files);
            }}
          >
            <span className="upload-icon">
              <CloudUpload size={30} />
            </span>
            <strong>Drag and drop a dataset here</strong>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,.xlsx,.json"
              hidden
              disabled={uploadMutation.isPending}
              onChange={(e) => {
                choose(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              className="secondary-button"
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={uploadMutation.isPending}
            >
              Browse files
            </button>
          </div>
          {file && (
            <div className="dataset-selected">
              <FileSpreadsheet size={22} />
              <div>
                <strong>{file.name}</strong>
                <small>{formatBytes(file.size)}</small>
              </div>
              <button
                className="icon-button"
                type="button"
                aria-label="Remove selected file"
                disabled={uploadMutation.isPending}
                onClick={() => setFile(null)}
              >
                <X size={18} />
              </button>
              <button
                className="primary-button"
                type="button"
                disabled={uploadMutation.isPending}
                onClick={() => uploadMutation.mutate(file)}
              >
                <UploadCloud size={16} /> {uploadMutation.isPending ? "Uploading…" : "Upload"}
              </button>
            </div>
          )}
          {file && <FilePreview file={file} />}
          {uploadMutation.isPending && (
            <p className="result-note" role="status">
              <RefreshCw size={12} className="spin" /> Uploading and validating the dataset. Please
              wait.
            </p>
          )}
          {uploadError && (
            <p className="result-error" role="alert">
              <AlertCircle size={15} /> {uploadError}
            </p>
          )}
        </div>
      </section>

      <section className="panel endpoint-card">
        <header className="endpoint-head">
          <div>
            <span className="method-badge">LIBRARY</span>
            <h3 className="endpoint-title">My datasets</h3>
          </div>
          <span className="viz-source">
            {listQuery.isPending
              ? "Loading…"
              : listQuery.isError
                ? "Unable to refresh"
                : `${filtered.length} of ${rows.length} datasets`}
          </span>
        </header>
        <div className="endpoint-body">
          <div className="library-filters">
            <div className="search-field report-search">
              <Search size={15} />
              <Input
                placeholder="Search datasets…"
                aria-label="Search datasets"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="viz-param-select" aria-label="Filter by type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="csv">CSV</SelectItem>
                <SelectItem value="xlsx">Excel</SelectItem>
                <SelectItem value="json">JSON</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
              <SelectTrigger className="viz-param-select" aria-label="Sort datasets">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest</SelectItem>
                <SelectItem value="name">Name</SelectItem>
                <SelectItem value="size">File size</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {listQuery.isPending ? (
            <div className="endpoint-loading">
              <RefreshCw size={18} className="spin" /> Loading datasets…
            </div>
          ) : listQuery.isError ? (
            <p className="result-error" role="alert">
              {listQuery.error instanceof Error
                ? listQuery.error.message
                : "Unable to load datasets."}
            </p>
          ) : filtered.length === 0 ? (
            <div className="viz-no-data">
              <Database size={22} />
              <p>
                {rows.length
                  ? "No datasets match your filters."
                  : "No datasets yet. Upload a file to get started."}
              </p>
            </div>
          ) : (
            <div className="result-table-wrap">
              <table className="result-table">
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>Type</th>
                    <th>Rows</th>
                    <th>Size</th>
                    <th>Uploaded</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <button
                          type="button"
                          className="table-file table-file-button"
                          onClick={() => setPreviewRow(row)}
                          aria-label={`Preview ${row.filename || "dataset"}`}
                        >
                          <FileSpreadsheet size={16} /> {row.filename || "Unnamed dataset"}
                        </button>
                      </td>
                      <td>{row.file_type || "—"}</td>
                      <td>{row.row_count ?? "—"}</td>
                      <td>{formatBytes(row.file_size)}</td>
                      <td>{formatDate(row.created_at)}</td>
                      <td>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Preview ${row.filename || "dataset"}`}
                          onClick={() => setPreviewRow(row)}
                        >
                          <Eye size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <div className="tool-info">
        <Info size={16} />
        <span>
          Files are validated and stored securely (maximum 25 MB, CSV/XLSX/JSON). The list shows
          records returned by the API.
        </span>
      </div>

      <DatasetPreviewDialog
        dataset={previewRow}
        open={!!previewRow}
        onOpenChange={(v) => {
          if (!v) setPreviewRow(null);
        }}
      />

      <ConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}

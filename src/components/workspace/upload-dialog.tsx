import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CloudUpload, FileSpreadsheet, Loader2, ShieldCheck, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { uploadDataset, validateDatasetFile } from "@/lib/api/datasets";
import { FilePreview } from "./datasets/file-preview";
export function UploadDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  function select(f: File | undefined) {
    if (!f || uploading) return;
    setError("");
    try {
      setFile(validateDatasetFile(f));
    } catch (e) {
      setFile(null);
      setError(e instanceof Error ? e.message : "Invalid file.");
    }
  }

  async function submit() {
    if (!file || uploading) return;
    setUploading(true);
    setError("");
    try {
      const { id } = await uploadDataset(file);
      await queryClient.invalidateQueries({ queryKey: ["dataset-library"] });
      await queryClient.invalidateQueries({ queryKey: ["datasets"] });
      onOpenChange(false);
      setFile(null);
      navigate({ to: "/datasets/$datasetId", params: { datasetId: id } });
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : "Upload failed."} Refresh the dataset list before retrying if the connection was interrupted.`,
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="upload-modal">
        <DialogTitle>Upload a dataset</DialogTitle>
        <DialogDescription>
          Good insights start with great data. CSV, XLSX or JSON up to 25 MB.
        </DialogDescription>
        <input
          ref={input}
          className="sr-only"
          type="file"
          aria-label="Dataset file"
          accept=".csv,.xlsx,.json"
          disabled={uploading}
          onChange={(e) => {
            select(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          className={`upload-dropzone ${dragging ? "dragging" : ""}`}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            select(e.dataTransfer.files[0]);
          }}
        >
          <span className="empty-icon">
            <CloudUpload size={28} />
          </span>
          <strong>Click to browse or drag and drop</strong>
          <span>CSV, XLSX or JSON files</span>
        </button>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {file && (
          <div className="selected-file">
            <FileSpreadsheet size={24} />
            <div>
              <strong>{file.name}</strong>
              <span>{(file.size / 1024).toFixed(1)} KB</span>
            </div>
            <button
              className="icon-button"
              aria-label="Remove selected file"
              disabled={uploading}
              onClick={() => {
                setFile(null);
                if (input.current) input.current.value = "";
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {file && <FilePreview file={file} />}
        <div className="upload-footer">
          <span>
            <ShieldCheck size={14} /> Your data stays yours
          </span>
          <button className="primary-button" disabled={!file || uploading} onClick={submit}>
            {uploading ? <Loader2 size={16} className="spin" /> : <CloudUpload size={16} />}
            {uploading ? "Uploading…" : "Upload dataset"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

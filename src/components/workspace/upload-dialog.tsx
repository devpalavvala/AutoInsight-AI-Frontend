import { useRef, useState } from "react";
import { CloudUpload, FileSpreadsheet, ShieldCheck, X, PlugZap } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fileError } from "@/lib/dataset-files";
export function UploadDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  function select(file: File | undefined) {
    if (!file) return;
    const issue = fileError(file.name);
    setError(issue ?? "");
    setFile(issue ? null : file);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="upload-modal">
        <DialogTitle>Upload a dataset</DialogTitle>
        <DialogDescription>Good insights start with great data. Bring yours in.</DialogDescription>
        <input
          ref={input}
          className="sr-only"
          type="file"
          aria-label="Dataset file"
          accept=".csv,.xlsx,.json"
          onChange={(e) => select(e.target.files?.[0])}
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
              <span>{(file.size / 1024).toFixed(1)} KB · Selected locally, not uploaded</span>
            </div>
            <button
              className="icon-button"
              aria-label="Remove selected file"
              onClick={() => {
                setFile(null);
                if (input.current) input.current.value = "";
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className="connection-notice">
          <PlugZap size={17} />
          <span>
            Connect your existing backend to securely upload and process datasets. No files are sent
            in preview.
          </span>
        </div>
        <div className="upload-footer">
          <span>
            <ShieldCheck size={14} /> Your data stays yours
          </span>
          <button className="primary-button" disabled>
            Upload dataset
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useState } from "react";
import { ImagePlus, X } from "lucide-react";

export default function PhotoUpload({ label, photos, onChange, id }) {
  const [previews, setPreviews] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const next = photos.map((photo) => ({
      ...photo,
      preview: photo.preview || photo.url || (photo.file ? URL.createObjectURL(photo.file) : ""),
    }));
    setPreviews(next);
    return () => next.forEach((photo) => {
      if (photo.preview && photo.file) URL.revokeObjectURL(photo.preview);
    });
  }, [photos]);

  function addFiles(event) {
    const selected = Array.from(event.target.files || []);
    const files = selected.filter((file) => file.type.startsWith("image/"));
    setError(files.length === selected.length ? "" : "Choose image files only. Unsupported files were not added.");
    onChange([...photos, ...files.map((file) => ({ name: file.name, file }))]);
    event.target.value = "";
  }

  function removePhoto(index) {
    setError("");
    onChange(photos.filter((_, photoIndex) => photoIndex !== index));
  }

  return (
    <div className="photo-upload">
      <span className="field-label" id={`${id}-label`}>{label}</span>
      <div className="photo-preview-list">
        {previews.map((photo, index) => (
          <div className="photo-preview" key={`${photo.name}-${index}`}>
            {photo.preview ? <img src={photo.preview} alt={photo.name} /> : <span className="photo-preview-placeholder"><ImagePlus size={19} /></span>}
            <span className="photo-name" title={photo.name}>{photo.name}</span>
            <span className="photo-state">{photo.storage_path ? "Saved evidence" : "Preview ready · local only"}</span>
            <button type="button" className="remove-photo" onClick={() => removePhoto(index)} aria-label={`Remove ${photo.name}`}><X size={14} /></button>
          </div>
        ))}
        <label className="photo-add" htmlFor={id}>
          <ImagePlus size={19} />
          <span>Add photo</span>
          <input
            id={id}
            type="file"
            accept="image/*"
            multiple
            onChange={addFiles}
            aria-labelledby={`${id}-label`}
            aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
          />
        </label>
      </div>
      <p className="field-help" id={`${id}-help`}>Image previews are processed in this browser only; files are not uploaded or persisted.</p>
      {error && <p className="photo-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}

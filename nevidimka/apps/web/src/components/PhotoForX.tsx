"use client";

import { useEffect, useId, useRef, useState } from "react";
import { GhostButton, Panel, PrimaryButton } from "@/components/ui";

const maxPhotoBytes = 5_000_000;
const linkStyle = "inline-flex min-h-10 items-center rounded-sm border border-line px-4 py-2 text-sm text-ink";

export function PhotoForX({ initialCaption = "" }: { initialCaption?: string }) {
  const photoId = useId();
  const captionId = useId();
  const photoInput = useRef<HTMLInputElement>(null);
  const captionInput = useRef<HTMLTextAreaElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [caption, setCaption] = useState(initialCaption);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    const image = new Image();
    let active = true;
    image.src = url;
    void image.decode().then(() => {
      if (active) setPreview({ file: photo, url });
    }).catch(() => {
      if (active) setError("Не удалось открыть фотографию. Выберите другой файл.");
    });
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  function choosePhoto(file: File | undefined) {
    setPhoto(null);
    setPreview(null);
    setError("");
    if (!file) return;
    const supported = file.type ? ["image/jpeg", "image/png"].includes(file.type) : /\.(?:jpe?g|png)$/i.test(file.name);
    if (!supported) return setError("Выберите фотографию в формате JPEG или PNG.");
    if (file.size > maxPhotoBytes) return setError("Фотография должна быть не больше 5 МБ.");
    setPhoto(file);
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(caption);
      setFeedback("Подпись скопирована.");
    } catch {
      captionInput.current?.focus();
      captionInput.current?.select();
      setFeedback("Скопируйте выделенную подпись вручную.");
    }
  }

  return (
    <Panel className="space-y-4">
      <div>
        <label htmlFor={photoId} className="block text-sm font-medium text-ink">Фото для X</label>
        <input
          id={photoId}
          ref={photoInput}
          type="file"
          accept="image/jpeg,image/png,.jpg,.jpeg,.png"
          aria-describedby={`${photoId}-hint`}
          onChange={(event) => choosePhoto(event.target.files?.[0])}
          className="mt-2 block w-full text-sm text-ink-dim file:mr-3 file:rounded-sm file:border file:border-line file:bg-panel-raised file:px-3 file:py-2 file:text-ink"
        />
        <p id={`${photoId}-hint`} className="mt-2 text-xs text-ink-dim">JPEG или PNG до 5 МБ.</p>
        {error && <p role="alert" className="mt-2 text-sm text-warn">{error}</p>}
      </div>
      {preview && preview.file === photo && (
        <div className="space-y-2">
          {/* The original stays in the browser and is read from a local blob URL. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.url} alt="Предпросмотр фото для X" className="max-h-60 w-full rounded-sm border border-line bg-base object-contain" />
          <a className={linkStyle} href={preview.url} download={preview.file.name}>Скачать фото</a>
        </div>
      )}
      <div>
        <label htmlFor={captionId} className="block text-sm font-medium text-ink">Подпись для X</label>
        <textarea
          id={captionId}
          ref={captionInput}
          rows={4}
          value={caption}
          onChange={(event) => { setCaption(event.target.value); setFeedback(""); }}
          className="mt-2 w-full rounded-sm border border-line bg-panel-raised p-2.5 text-sm text-ink"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <PrimaryButton type="button" disabled={!caption.trim()} onClick={copyCaption}>Скопировать подпись</PrimaryButton>
        <a className={linkStyle} href="https://x.com/compose/post" target="_blank" rel="noopener noreferrer">Открыть X</a>
        {photo && <GhostButton type="button" onClick={() => {
          choosePhoto(undefined);
          if (photoInput.current) photoInput.current.value = "";
        }}>Убрать фото</GhostButton>}
      </div>
      {feedback && <p role="status" className="text-xs text-ink-dim">{feedback}</p>}
    </Panel>
  );
}

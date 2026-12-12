import type { UploadKind } from '@shared/schemas';
import { ImageIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { errorMessage, uploadImage } from '@/lib/api';

interface ImageFieldProps {
  kind: UploadKind;
  label: string;
  value: string;
  onChange: (path: string) => void;
}

export function ImageField({ kind, label, value, onChange }: ImageFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [busy, setBusy] = useState(false);

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const saved = await uploadImage(kind, file);
      onChange(saved.path);
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="grid gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      <div className="flex flex-wrap items-center gap-3">
        {value ? (
          <img src={value} alt="" className="size-20 rounded-xl border border-line object-cover" />
        ) : (
          <div className="flex size-20 items-center justify-center rounded-xl border border-dashed border-line text-muted">
            <ImageIcon className="size-6" />
          </div>
        )}
        <input
          id={inputId}
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(event) => void upload(event.target.files?.[0])}
        />
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}>
            Remove
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">PNG, JPEG or WebP.</p>
    </div>
  );
}

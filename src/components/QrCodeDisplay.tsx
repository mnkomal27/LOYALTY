import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
import { Skeleton } from './ui/MotionPrimitives';
import { haptics } from '../lib/haptics';

interface QrCodeDisplayProps {
  value: string;
  size?: number;
  label?: string;
  downloadName?: string;
  lightSurface?: boolean;
  className?: string;
}

export function QrCodeDisplay({
  value,
  size = 220,
  label,
  downloadName,
  lightSurface = true,
  className = '',
}: QrCodeDisplayProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: lightSurface ? '#09090B' : '#F4F4F5',
        light: lightSurface ? '#FFFFFF' : '#121215',
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Unable to generate QR code. Refresh the page and try again.');
      });
    return () => {
      active = false;
    };
  }, [value, size, lightSurface]);

  const handleDownload = () => {
    if (!dataUrl) return;
    haptics.success();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = downloadName ?? 'mnprojects-qr.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  if (error) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#121215] p-6 text-center text-xs text-zinc-400">
        {error}
      </div>
    );
  }

  return (
    <div className={`inline-flex flex-col items-center gap-3 ${className}`}>
      <div
        className={`overflow-hidden rounded-xl border p-2.5 transition-all duration-300 ${
          lightSurface
            ? 'border-zinc-200 bg-white shadow-sm'
            : 'border-white/12 bg-[#121215]'
        }`}
        style={{ width: size + 20, height: size + 20 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={label ?? 'QR code'}
            width={size}
            height={size}
            className="h-full w-full object-contain animate-fade-in"
          />
        ) : (
          <Skeleton className="h-full w-full rounded-lg bg-zinc-300/40" />
        )}
      </div>
      {label && <p className="text-center text-xs text-zinc-400">{label}</p>}
      {downloadName && dataUrl && (
        <button
          type="button"
          onClick={handleDownload}
          className="btn-press inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          Download QR PNG
        </button>
      )}
    </div>
  );
}

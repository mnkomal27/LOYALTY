import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, Keyboard, RefreshCw } from 'lucide-react';
import { FieldError } from './ui/MotionPrimitives';
import { haptics } from '../lib/haptics';

interface QrCameraScannerProps {
  onScan: (decodedText: string) => void;
  disabled?: boolean;
}

export function QrCameraScanner({ onScan, disabled = false }: QrCameraScannerProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const containerId = `qr-reader-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [manualToken, setManualToken] = useState('');
  const [manualError, setManualError] = useState<string>('');

  const stopCamera = async () => {
    const inst = scannerRef.current;
    if (!inst) return;
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
      inst.clear();
    } catch {
      // ignore cleanup error
    }
    scannerRef.current = null;
    setScanning(false);
  };

  const startCamera = async () => {
    haptics.tap();
    setCameraError('');
    await stopCamera();
    try {
      const scanner = new Html5Qrcode(containerId);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const now = Date.now();
          if (
            decodedText === lastScanRef.current.value &&
            now - lastScanRef.current.time < 2500
          ) {
            return;
          }
          lastScanRef.current = { value: decodedText, time: now };
          haptics.success();
          onScanRef.current(decodedText.trim());
        },
        () => {
          // ignore per-frame decode misses
        },
      );
      setScanning(true);
    } catch (err) {
      haptics.error();
      const msg = err instanceof Error ? err.message : '';
      if (/permission|notallowed/i.test(msg)) {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser site settings, or paste the customer token below.',
        );
      } else {
        setCameraError(
          'Could not start the camera on this browser. Paste the customer card QR token below to verify manually.',
        );
      }
      setScanning(false);
    }
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualToken.trim();
    if (cleaned.length < 10) {
      setManualError('Enter the complete QR token (at least 10 characters) shown on the customer pass.');
      haptics.error();
      return;
    }
    setManualError('');
    haptics.tap();
    onScan(cleaned);
    setManualToken('');
  };

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0B0C0E]">
        <div
          id={containerId}
          className={`w-full ${scanning ? 'min-h-[260px]' : 'h-0 overflow-hidden'}`}
        />

        {scanning && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div className="animate-scan-beam h-1/2 w-full border-b border-white/40 bg-gradient-to-b from-transparent to-white/[0.06]" />
          </div>
        )}

        {!scanning && (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-zinc-200">
              <Camera className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-zinc-100">
                Ready to scan customer QR card
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-400">
                Enable camera access to scan a customer&apos;s loyalty pass directly from your phone or tablet.
              </p>
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={() => void startCamera()}
              className="btn-press mt-1 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-4 w-4" strokeWidth={1.75} />
              Enable Camera Scanner
            </button>
          </div>
        )}
      </div>

      {scanning && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-zinc-400">Align the customer&apos;s QR code inside the camera frame.</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void startCamera()}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Restart
            </button>
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                void stopCamera();
              }}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CameraOff className="h-3.5 w-3.5" strokeWidth={1.75} />
              Stop Camera
            </button>
          </div>
        </div>
      )}

      {cameraError && <FieldError message={cameraError} />}

      <form onSubmit={handleManualSubmit} className="border-t border-white/10 pt-4">
        <label className="mb-2 flex items-center gap-1.5 text-xs font-medium text-zinc-400">
          <Keyboard className="h-3.5 w-3.5" strokeWidth={1.75} />
          Or verify using QR token directly
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={manualToken}
            onChange={(e) => {
              setManualToken(e.target.value);
              if (manualError) setManualError('');
            }}
            placeholder="Paste customer QR token"
            className="flex-1 rounded-lg border border-white/12 bg-[#121316] px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
          />
          <button
            type="submit"
            disabled={disabled || !manualToken.trim()}
            className="btn-press rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Verify
          </button>
        </div>
        <FieldError message={manualError} />
      </form>
    </div>
  );
}

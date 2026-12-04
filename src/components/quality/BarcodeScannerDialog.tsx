import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Camera, Image as ImageIcon, ScanLine } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface BarcodeScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (value: string) => void;
}

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onDetected,
}: BarcodeScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const readFromPhoto = async (file?: File) => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    try {
      controlsRef.current?.stop();
      const result = await new BrowserMultiFormatReader().decodeFromImageUrl(objectUrl);
      const value = result.getText().trim();
      if (!value) throw new Error("empty-code");
      onDetected(value);
      onOpenChange(false);
    } catch {
      setError("Não foi possível identificar o código na foto. Aproxime a câmera, evite reflexos e tente novamente.");
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  useEffect(() => {
    if (!open || !videoRef.current) return;

    detectedRef.current = false;
    setError(null);
    const reader = new BrowserMultiFormatReader();
    let cancelled = false;

    void reader
      .decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        videoRef.current,
        (result, _scanError, controls) => {
          controlsRef.current = controls;
          if (!result || detectedRef.current || cancelled) return;
          const value = result.getText().trim();
          if (!value) return;
          detectedRef.current = true;
          controls.stop();
          onDetected(value);
          onOpenChange(false);
        },
      )
      .then((controls) => {
        if (cancelled) controls.stop();
        else controlsRef.current = controls;
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            "Não foi possível abrir a câmera. Verifique a permissão ou digite o código manualmente.",
          );
        }
      });

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [onDetected, onOpenChange, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-lg overflow-hidden rounded-2xl border-0 p-0">
        <DialogHeader className="px-5 pb-3 pt-5">
          <DialogTitle className="flex items-center gap-2 text-lg font-black text-[#173D6E]">
            <Camera className="h-5 w-5" /> Escanear código de barras
          </DialogTitle>
          <DialogDescription className="text-sm leading-5 text-[#60758A]">
            Aponte a câmera para o código e mantenha o celular firme.
          </DialogDescription>
        </DialogHeader>

        <div className="relative aspect-[3/4] max-h-[65vh] w-full overflow-hidden bg-[#06182C] sm:aspect-video">
          <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
          {!error && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-32 w-[82%] rounded-2xl border-2 border-white/90 shadow-[0_0_0_999px_rgba(3,18,34,0.38)]">
                <ScanLine className="absolute -left-8 top-1/2 h-6 w-6 -translate-y-1/2 text-white" />
                <div className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-[#E30613] shadow-[0_0_10px_#E30613]" />
              </div>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-bold leading-6 text-white">
              {error}
            </div>
          )}
        </div>

        <div className="space-y-2 bg-[#EDF4FA] px-5 py-3 text-center text-xs font-semibold text-[#31597D]">
          <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => void readFromPhoto(event.target.files?.[0])} />
          <button type="button" onClick={() => fileInputRef.current?.click()} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#8FB2D2] bg-white text-sm font-black text-[#173D6E] shadow-sm active:scale-[0.99]">
            <ImageIcon className="h-4 w-4" /> Fotografar o código
          </button>
          <p>A leitura é automática. Nenhuma imagem é salva pelo sistema.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Camera, CheckCircle2, Loader2, RefreshCw, ScanLine, Trash2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface BarcodeScannerDialogProps {
  open: boolean;
  initialStream?: MediaStream | null;
  saving?: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (values: string[]) => Promise<boolean>;
}

type ScannerStatus = "STARTING" | "SEARCHING" | "READ" | "DUPLICATE" | "WAITING" | "ERROR";

const statusText: Record<ScannerStatus, string> = {
  STARTING: "Abrindo a câmera…",
  SEARCHING: "Pronto. Aponte para o próximo código.",
  READ: "Código lido e adicionado à lista.",
  DUPLICATE: "Este código já está na lista. Continue com a próxima caixa.",
  WAITING: "Ainda não consegui ler. Aproxime a etiqueta e evite reflexos.",
  ERROR: "Não foi possível abrir a câmera. Confira a permissão e escolha outra câmera.",
};

export function BarcodeScannerDialog({ open, initialStream, saving = false, onOpenChange, onComplete }: BarcodeScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const collectedRef = useRef<Set<string>>(new Set());
  const lastReadRef = useRef(Date.now());
  const statusTimerRef = useRef<number | null>(null);
  const retryCameraRef = useRef<() => void>(() => undefined);
  const [codes, setCodes] = useState<string[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [status, setStatus] = useState<ScannerStatus>("STARTING");
  const [lastCode, setLastCode] = useState("");
  const [cameraError, setCameraError] = useState("");

  const scheduleSearching = useCallback(() => {
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatus("SEARCHING"), 1300);
  }, []);

  const registerCode = useCallback((rawValue: string) => {
    const value = rawValue.trim();
    if (!value) return;
    lastReadRef.current = Date.now();
    setLastCode(value);
    if (collectedRef.current.has(value)) {
      setStatus("DUPLICATE");
      scheduleSearching();
      return;
    }
    collectedRef.current.add(value);
    setCodes((current) => [value, ...current]);
    setStatus("READ");
    if (navigator.vibrate) navigator.vibrate(80);
    scheduleSearching();
  }, [scheduleSearching]);

  useEffect(() => {
    if (!open) return;
    collectedRef.current = new Set();
    lastReadRef.current = Date.now();
    setCodes([]);
    setLastCode("");
    setCameraError("");
    setStatus("STARTING");
  }, [open]);

  useEffect(() => {
    if (!open || status !== "STARTING") return;
    const watchdog = window.setTimeout(() => {
      controlsRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraError("A câmera não respondeu. No iPhone, permita a câmera nos Ajustes do Site do Safari e toque em Tentar novamente.");
      setStatus("ERROR");
    }, 12000);
    return () => window.clearTimeout(watchdog);
  }, [open, status]);

  useEffect(() => {
    if (!open || !videoRef.current) return;
    const reader = new BrowserMultiFormatReader();
    let cancelled = false;
    let timedOut = false;
    setStatus("STARTING");
    setCameraError("");
    const onResult = (result: { getText: () => string } | undefined, _error: unknown, controls: IScannerControls) => {
      controlsRef.current = controls;
      if (result && !cancelled) registerCode(result.getText());
    };
    const constraints: MediaStreamConstraints = {
      audio: false,
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    };
    const explainCameraError = (error: unknown) => {
      const name = error instanceof DOMException ? error.name : "";
      if (!window.isSecureContext) return "A câmera exige uma conexão HTTPS segura.";
      if (!navigator.mediaDevices?.getUserMedia) return "Este navegador não disponibiliza acesso à câmera.";
      if (name === "NotAllowedError" || name === "SecurityError") return "A permissão da câmera está bloqueada. No iPhone, toque em aA na barra do Safari, abra Ajustes do Site e permita a Câmera.";
      if (name === "NotFoundError" || name === "OverconstrainedError") return "Nenhuma câmera compatível foi encontrada. Tente selecionar outra câmera.";
      if (name === "NotReadableError" || name === "AbortError") return "A câmera está sendo usada por outro aplicativo ou não pôde ser iniciada.";
      if (error instanceof Error && error.message === "camera-timeout") return "O celular não entregou a imagem da câmera. Confira a permissão do site e toque em Tentar novamente.";
      if (error instanceof Error && error.message === "video-frame-timeout") return "A câmera foi autorizada, mas o Safari não exibiu a imagem. Feche outras aplicações que usam a câmera e tente novamente.";
      return "Não foi possível iniciar a câmera. Confira a permissão do navegador e tente novamente.";
    };
    const startCamera = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("camera-unavailable");
      const liveInitialStream = !deviceId && initialStream?.getVideoTracks().some((track) => track.readyState === "live")
        ? initialStream
        : null;
      const cameraRequest = (liveInitialStream ? Promise.resolve(liveInitialStream) : navigator.mediaDevices.getUserMedia(constraints)).then((stream) => {
        if (cancelled || timedOut) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("camera-timeout");
        }
        return stream;
      });
      const timeout = new Promise<never>((_, reject) => window.setTimeout(() => {
        timedOut = true;
        reject(new Error("camera-timeout"));
      }, 10000));
      const stream = await Promise.race([cameraRequest, timeout]);
      if (cancelled) return;
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("camera-unavailable");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      const firstFrame = new Promise<void>((resolve, reject) => {
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
          resolve();
          return;
        }
        const cleanup = () => {
          window.clearTimeout(timeoutId);
          window.clearInterval(framePoll);
          video.removeEventListener("loadedmetadata", ready);
          video.removeEventListener("loadeddata", ready);
          video.removeEventListener("canplay", ready);
          video.removeEventListener("playing", ready);
        };
        const ready = () => {
          cleanup();
          resolve();
        };
        const timeoutId = window.setTimeout(() => {
          cleanup();
          reject(new Error("video-frame-timeout"));
        }, 8000);
        const framePoll = window.setInterval(() => {
          if (video.videoWidth > 0 && video.videoHeight > 0) ready();
        }, 150);
        video.addEventListener("loadedmetadata", ready, { once: true });
        video.addEventListener("loadeddata", ready, { once: true });
        video.addEventListener("canplay", ready, { once: true });
        video.addEventListener("playing", ready, { once: true });
      });
      void video.play().catch(() => undefined);
      await firstFrame;
      if (cancelled) return;
      setStatus("SEARCHING");
      const controls = reader.scan(video, onResult, (scanError) => {
        if (!cancelled && scanError) {
          setCameraError("A imagem da câmera abriu, mas o leitor não conseguiu processar os quadros. Toque em Tentar novamente.");
          setStatus("ERROR");
        }
      });
      if (cancelled) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
      const available = await BrowserMultiFormatReader.listVideoInputDevices().catch(() => []);
      if (!cancelled) setDevices(available);
    };
    const runStartCamera = () => {
      timedOut = false;
      setCameraError("");
      setStatus("STARTING");
      void startCamera().catch((error) => {
        if (!cancelled) {
          setCameraError(explainCameraError(error));
          setStatus("ERROR");
        }
      });
    };
    retryCameraRef.current = runStartCamera;
    runStartCamera();
    const waitingTimer = window.setInterval(() => {
      if (Date.now() - lastReadRef.current > 4500) setStatus((current) => current === "SEARCHING" ? "WAITING" : current);
    }, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(waitingTimer);
      controlsRef.current?.stop();
      controlsRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [deviceId, initialStream, open, registerCode]);

  useEffect(() => () => { if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current); }, []);

  const removeCode = (code: string) => {
    collectedRef.current.delete(code);
    setCodes((current) => current.filter((item) => item !== code));
  };
  const discard = () => {
    if (saving) return;
    controlsRef.current?.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    onOpenChange(false);
  };
  const finish = async () => {
    if (!codes.length || saving) return;
    controlsRef.current?.stop();
    const completed = await onComplete([...codes].reverse());
    if (completed) onOpenChange(false);
  };
  const statusColor = status === "READ"
    ? "border-[#5CB890] bg-[#EAF7F1] text-[#126245]"
    : status === "DUPLICATE" || status === "WAITING"
      ? "border-[#E2B964] bg-[#FFF7E5] text-[#7A5210]"
      : status === "ERROR"
        ? "border-[#E4A4AC] bg-[#FFF0F1] text-[#A51E2D]"
        : "border-[#75A3CD] bg-[#EAF3FB] text-[#194E82]";

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && discard()}>
      <DialogContent className="flex h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-6xl flex-col overflow-hidden rounded-2xl border-0 p-0 sm:h-[min(820px,calc(100dvh-2rem))]">
        <DialogHeader className="shrink-0 border-b border-[#DCE6EF] px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-black text-[#173D6E] sm:text-xl"><Camera className="h-5 w-5" /> Leitura contínua de caixas</DialogTitle>
              <DialogDescription className="mt-1 text-xs leading-5 text-[#60758A] sm:text-sm">Leia uma etiqueta após a outra. Nada será salvo até você concluir. <span className="whitespace-nowrap font-black text-[#1B58A0]">Leitor v4</span></DialogDescription>
            </div>
            <div className="shrink-0 rounded-xl bg-[#173D6E] px-3 py-2 text-center text-white"><strong className="block text-xl font-black leading-none">{codes.length}</strong><span className="text-[9px] font-bold uppercase tracking-wider">coletadas</span></div>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(310px,.75fr)]">
          <div className="flex min-h-[300px] flex-col bg-[#06182C] lg:min-h-0">
            {devices.length > 1 && <div className="shrink-0 border-b border-white/15 bg-[#0C2744] p-3"><label className="mb-1 block text-[9px] font-black uppercase tracking-wider text-white/70">Câmera</label><select value={deviceId} onChange={(event) => setDeviceId(event.target.value)} className="h-10 w-full rounded-lg border border-white/20 bg-[#173D6E] px-3 text-sm font-bold text-white outline-none"><option value="">Automática</option>{devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Câmera ${index + 1}`}</option>)}</select></div>}
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <video ref={videoRef} muted playsInline autoPlay className="h-full w-full object-cover" />
              {status !== "ERROR" && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="relative h-28 w-[82%] max-w-2xl rounded-2xl border-2 border-white/90 shadow-[0_0_0_999px_rgba(3,18,34,0.36)] sm:h-40"><ScanLine className="absolute -left-8 top-1/2 h-6 w-6 -translate-y-1/2 text-white" /><div className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-[#E30613] shadow-[0_0_10px_#E30613]" /></div></div>}
              {status === "ERROR" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center text-sm font-bold leading-6 text-white"><XCircle className="h-10 w-10 text-[#F28D98]" /><p>{cameraError || statusText.ERROR}</p><Button type="button" onClick={() => retryCameraRef.current()} className="h-11 bg-white font-black text-[#173D6E] hover:bg-[#EAF3FB]"><RefreshCw className="mr-2 h-4 w-4" /> Tentar novamente</Button></div>}
            </div>
            <div className={`m-3 flex shrink-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-xs font-bold sm:text-sm ${statusColor}`}>
              {status === "STARTING" ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : status === "READ" ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : status === "ERROR" ? <XCircle className="h-5 w-5 shrink-0" /> : <ScanLine className="h-5 w-5 shrink-0" />}
              <div><p>{status === "ERROR" ? (cameraError || statusText.ERROR) : statusText[status]}</p>{lastCode && <p className="mt-0.5 break-all font-mono text-[11px] opacity-80">Último: {lastCode}</p>}</div>
            </div>
          </div>

          <div className="flex min-h-0 flex-col border-t border-[#DCE6EF] bg-[#F6F8FB] lg:border-l lg:border-t-0">
            <div className="flex shrink-0 items-center justify-between border-b border-[#DCE6EF] px-4 py-3"><div><h3 className="text-sm font-black text-[#173D6E]">Caixas coletadas</h3><p className="text-[11px] font-medium text-[#60758A]">Você pode retirar uma leitura incorreta.</p></div>{codes.length > 0 && <button type="button" onClick={() => { collectedRef.current.clear(); setCodes([]); }} className="text-xs font-black text-[#B42332]">Limpar</button>}</div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 sm:p-4">
              {codes.map((code, index) => <div key={code} className="flex items-center gap-3 rounded-xl border border-[#B9D8C8] bg-white p-3 shadow-sm"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E4F4EC] text-xs font-black text-[#126245]">{codes.length - index}</span><div className="min-w-0 flex-1"><p className="break-all font-mono text-sm font-black text-[#173D6E]">{code}</p><p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-[#16805B]">Leitura confirmada</p></div><button type="button" onClick={() => removeCode(code)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4B8BE] text-[#B42332]" aria-label={`Retirar código ${code}`}><Trash2 className="h-4 w-4" /></button></div>)}
              {!codes.length && <div className="flex h-full min-h-28 items-center justify-center rounded-xl border border-dashed border-[#BFCEDD] bg-white p-6 text-center text-xs font-semibold leading-5 text-[#60758A]">A lista será preenchida automaticamente a cada leitura.</div>}
            </div>
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-[#DCE6EF] bg-white p-3 sm:flex sm:justify-end sm:px-6 sm:py-4">
          <Button type="button" variant="outline" disabled={saving} onClick={discard} className="h-12 rounded-xl border-[#9CB1C4] font-black text-[#526A82]">Sair sem salvar</Button>
          <Button type="button" disabled={!codes.length || saving} onClick={() => void finish()} className="h-12 rounded-xl bg-[#167451] px-7 font-black hover:bg-[#126245]">{saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="mr-2 h-5 w-5" />} Concluir {codes.length ? `(${codes.length})` : ""}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

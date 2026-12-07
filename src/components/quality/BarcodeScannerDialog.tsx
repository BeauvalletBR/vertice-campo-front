import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, CheckCircle2, Loader2, ScanLine, Trash2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface BarcodeScannerDialogProps {
  open: boolean;
  saving?: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (values: string[]) => Promise<boolean>;
}

type ScannerStatus = "IDLE" | "STARTING" | "SEARCHING" | "READ" | "DUPLICATE" | "WAITING" | "ERROR";
type CameraOption = { id: string; label: string };

const getTechnicalCameraError = (error: unknown, stage: string) => {
  const candidate = error as { name?: unknown; message?: unknown; constraint?: unknown } | null;
  const name = String(candidate?.name || "UnknownError");
  const message = String(candidate?.message || error || "Sem mensagem retornada pelo navegador");
  const constraint = candidate?.constraint ? ` | constraint=${String(candidate.constraint)}` : "";
  const mediaDevices = Boolean(navigator.mediaDevices?.getUserMedia);
  return [
    `etapa=${stage}`,
    `erro=${name}: ${message}${constraint}`,
    `https=${window.isSecureContext}`,
    `protocolo=${window.location.protocol}`,
    `pagina=${document.visibilityState}`,
    `getUserMedia=${mediaDevices}`,
    `navegador=${navigator.userAgent}`,
  ].join("\n");
};

const formats = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODABAR,
];

export function BarcodeScannerDialog({ open, saving = false, onOpenChange, onComplete }: BarcodeScannerDialogProps) {
  const reactId = useId();
  const scannerId = `quality-barcode-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const readerRef = useRef<Html5Qrcode | null>(null);
  const collectedRef = useRef<Set<string>>(new Set());
  const lastReadRef = useRef(Date.now());
  const statusTimerRef = useRef<number | null>(null);
  const videoHealthTimerRef = useRef<number | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [status, setStatus] = useState<ScannerStatus>("IDLE");
  const [lastCode, setLastCode] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [technicalError, setTechnicalError] = useState("");
  const [cameraStage, setCameraStage] = useState("");
  const [devices, setDevices] = useState<CameraOption[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [recommendedDeviceId, setRecommendedDeviceId] = useState("");
  const [liveDiagnostic, setLiveDiagnostic] = useState("");

  const scheduleSearching = useCallback(() => {
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatus("SEARCHING"), 1100);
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

  const stopReader = useCallback(async () => {
    if (videoHealthTimerRef.current) {
      window.clearTimeout(videoHealthTimerRef.current);
      videoHealthTimerRef.current = null;
    }
    const reader = readerRef.current;
    readerRef.current = null;
    if (!reader) return;
    try {
      if (reader.isScanning) await reader.stop();
    } catch {
      // A câmera pode já ter sido encerrada pelo navegador.
    }
    try {
      reader.clear();
    } catch {
      // O elemento pode já ter sido removido ao fechar o diálogo.
    }
  }, []);

  const explainError = (error: unknown) => {
    const candidate = error as { name?: unknown; message?: unknown } | null;
    const message = `${String(candidate?.name || "")} ${String(candidate?.message || error || "")}`;
    if (/CameraStartTimeout/i.test(message)) return "O navegador não respondeu à solicitação da câmera em 18 segundos.";
    if (/permission|notallowed|denied/i.test(message)) return "Permissão da câmera negada. Permita a câmera para este site e tente novamente.";
    if (/notfound|no camera|device/i.test(message)) return "Nenhuma câmera compatível foi encontrada neste aparelho.";
    if (/notreadable|could not start|trackstart/i.test(message)) return "A câmera está ocupada por outro aplicativo. Feche-o e tente novamente.";
    if (/abort/i.test(message)) return "O iPhone interrompeu a abertura da câmera. Feche outras abas que usam câmera e tente novamente.";
    return "Não foi possível iniciar o leitor. Consulte o diagnóstico técnico abaixo.";
  };

  const startCamera = useCallback(async (requestedDeviceId?: string) => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Este navegador não permite câmera neste endereço. Abra o Vértice por HTTPS.");
      setTechnicalError(getTechnicalCameraError(new Error("getUserMedia indisponível"), "validação do navegador"));
      setStatus("ERROR");
      return;
    }
    // No primeiro uso não pode haver um `await` antes de reader.start(). O Safari
    // do iPhone pode perder a ativação do toque e nunca abrir a câmera.
    if (readerRef.current) await stopReader();
    setCameraError("");
    setTechnicalError("");
    setLiveDiagnostic("");
    setRecommendedDeviceId("");
    setCameraStage("Solicitando acesso à câmera do aparelho…");
    setStatus("STARTING");
    lastReadRef.current = Date.now();
    let startTimeout: number | null = null;
    let startFinished = false;
    let startTimedOut = false;
    try {
      const reader = new Html5Qrcode(scannerId, {
        formatsToSupport: formats,
        useBarCodeDetectorIfSupported: false,
        verbose: false,
      });
      readerRef.current = reader;
      const startPromise = reader.start(
        requestedDeviceId || { facingMode: "environment" },
        {
          fps: 10,
          disableFlip: false,
          qrbox: (width, height) => ({
            width: Math.max(180, Math.floor(width * 0.84)),
            height: Math.max(80, Math.min(150, Math.floor(height * 0.4))),
          }),
        },
        (decodedText) => registerCode(decodedText),
        () => undefined,
      );
      void startPromise.then(async () => {
        if (!startTimedOut) return;
        try {
          if (reader.isScanning) await reader.stop();
          reader.clear();
        } catch {
          // A tentativa atrasada pode já ter sido encerrada pelo navegador.
        }
      }).catch(() => undefined);
      const timeoutPromise = new Promise<never>((_, reject) => {
        startTimeout = window.setTimeout(() => {
          startTimedOut = true;
          reject(new DOMException("A solicitação da câmera não respondeu em 18 segundos.", "CameraStartTimeout"));
        }, 18000);
      });
      await Promise.race([startPromise, timeoutPromise]);
      startFinished = true;
      if (startTimeout) window.clearTimeout(startTimeout);
      setCameraStage("Câmera aberta. Preparando a leitura…");
      const cameras = await Html5Qrcode.getCameras().catch(() => []);
      setDevices(cameras.map((camera) => ({ id: camera.id, label: camera.label })));
      const active = reader.getRunningTrackSettings().deviceId;
      if (active) setDeviceId(active);
      const activeCamera = cameras.find((camera) => camera.id === active);
      const isUltraWide = /ultra|0[,.]5|ultrawide/i.test(activeCamera?.label || "");
      const regularRearCamera = cameras.find((camera) => {
        const label = camera.label || "";
        return /traseira|back|rear|environment/i.test(label)
          && !/ultra|0[,.]5|ultrawide|frontal|front/i.test(label);
      });
      if (isUltraWide && regularRearCamera && regularRearCamera.id !== active) {
        setRecommendedDeviceId(regularRearCamera.id);
      }

      const scannerElement = document.getElementById(scannerId);
      const video = scannerElement?.querySelector("video") as HTMLVideoElement | null;
      if (!video) {
        throw new DOMException("O leitor iniciou, mas não criou o elemento de vídeo.", "VideoElementMissing");
      }
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      // O html5-qrcode já inicia a reprodução internamente. Chamar play() outra
      // vez no iOS pode abortar o fluxo ativo com "The operation was aborted".
      // A saúde do vídeo é confirmada abaixo pela resolução e pelos frames.

      const track = video.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : null;
      const settings = track?.getSettings();
      const buildLiveDiagnostic = () => {
        const quality = typeof video.getVideoPlaybackQuality === "function" ? video.getVideoPlaybackQuality() : null;
        return [
          `camera=${activeCamera?.label || settings?.deviceId || "não identificada"}`,
          `track=${track?.readyState || "ausente"}; enabled=${String(track?.enabled)}; muted=${String(track?.muted)}`,
          `video=${video.videoWidth}x${video.videoHeight}; readyState=${video.readyState}; paused=${video.paused}`,
          `frames=${quality?.totalVideoFrames ?? "não informado"}`,
          `facingMode=${settings?.facingMode || "não informado"}`,
        ].join("\n");
      };
      setLiveDiagnostic(buildLiveDiagnostic());
      setStatus("SEARCHING");

      videoHealthTimerRef.current = window.setTimeout(() => {
        const hasDimensions = video.videoWidth > 0 && video.videoHeight > 0;
        // Em alguns iPhones totalVideoFrames permanece 0 para MediaStream mesmo
        // com vídeo válido; readyState + dimensões são o indicador confiável.
        const hasFrames = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
        const diagnostic = buildLiveDiagnostic();
        setLiveDiagnostic(diagnostic);
        if (!hasDimensions || !hasFrames || video.paused || track?.readyState === "ended") {
          setCameraError("A câmera foi autorizada, mas o iPhone não entregou imagem ao leitor.");
          setTechnicalError(`${diagnostic}\n${getTechnicalCameraError(new Error("Fluxo de vídeo sem quadros"), "verificação dos frames")}`);
          setStatus("ERROR");
          void stopReader();
        }
      }, 4500);
    } catch (error) {
      if (startTimeout) window.clearTimeout(startTimeout);
      setTechnicalError(getTechnicalCameraError(error, startFinished ? "preparação do leitor" : "abertura da câmera"));
      await stopReader();
      setCameraError(explainError(error));
      setCameraStage("");
      setStatus("ERROR");
    }
  }, [registerCode, scannerId, stopReader]);

  useEffect(() => {
    if (open) {
      collectedRef.current = new Set();
      setCodes([]);
      setLastCode("");
      setCameraError("");
      setTechnicalError("");
      setCameraStage("");
      setDevices([]);
      setDeviceId("");
      setRecommendedDeviceId("");
      setLiveDiagnostic("");
      setStatus("IDLE");
      return;
    }
    void stopReader();
  }, [open, stopReader]);

  useEffect(() => {
    if (!open || status !== "SEARCHING") return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastReadRef.current > 4500) setStatus("WAITING");
    }, 900);
    return () => window.clearInterval(timer);
  }, [open, status]);

  useEffect(() => () => {
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    void stopReader();
  }, [stopReader]);

  const changeCamera = async (nextDeviceId: string) => {
    setDeviceId(nextDeviceId);
    if (nextDeviceId) window.localStorage.setItem("quality-preferred-camera", nextDeviceId);
    await startCamera(nextDeviceId || undefined);
  };

  const discard = async () => {
    if (saving) return;
    await stopReader();
    onOpenChange(false);
  };

  const finish = async () => {
    if (!codes.length || saving) return;
    await stopReader();
    const completed = await onComplete([...codes].reverse());
    if (completed) onOpenChange(false);
  };

  const removeCode = (code: string) => {
    collectedRef.current.delete(code);
    setCodes((current) => current.filter((item) => item !== code));
  };

  const statusMessage = status === "STARTING" ? "Iniciando a câmera…"
    : status === "SEARCHING" ? "Pronto. Aponte para o próximo código."
      : status === "READ" ? "Código lido e adicionado à lista."
        : status === "DUPLICATE" ? "Este código já está na lista. Continue com a próxima caixa."
          : status === "WAITING" ? "Ainda não consegui ler. Aproxime a etiqueta e evite reflexos."
            : cameraError;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && void discard()}>
      <DialogContent className="flex h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-6xl flex-col overflow-hidden rounded-2xl border-0 p-0 sm:h-[min(820px,calc(100dvh-2rem))]">
        <DialogHeader className="shrink-0 border-b border-[#DCE6EF] px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div><DialogTitle className="flex items-center gap-2 text-lg font-black text-[#173D6E] sm:text-xl"><Camera className="h-5 w-5" /> Leitura contínua de caixas</DialogTitle><DialogDescription className="mt-1 text-xs leading-5 text-[#60758A] sm:text-sm">Leia uma etiqueta após a outra. Nada será salvo até você concluir. <span className="whitespace-nowrap font-black text-[#1B58A0]">Leitor diagnóstico v8</span></DialogDescription></div>
            <div className="shrink-0 rounded-xl bg-[#173D6E] px-3 py-2 text-center text-white"><strong className="block text-xl font-black leading-none">{codes.length}</strong><span className="text-[9px] font-bold uppercase tracking-wider">coletadas</span></div>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(310px,.75fr)]">
          <div className="flex min-h-[320px] flex-col bg-[#06182C] lg:min-h-0">
            {devices.length > 1 && <div className="shrink-0 border-b border-white/15 bg-[#0C2744] p-3"><label className="mb-1 block text-[9px] font-black uppercase tracking-wider text-white/70">Câmera</label><select value={deviceId} onChange={(event) => void changeCamera(event.target.value)} className="h-10 w-full rounded-lg border border-white/20 bg-[#173D6E] px-3 text-sm font-bold text-white outline-none">{devices.map((device, index) => <option key={device.id} value={device.id}>{device.label || `Câmera ${index + 1}`}</option>)}</select>{recommendedDeviceId && <button type="button" onClick={() => void changeCamera(recommendedDeviceId)} className="mt-2 w-full rounded-lg border border-[#F0C36D] bg-[#FFF4D6] px-3 py-2 text-xs font-black text-[#6E4A08]">Usar câmera traseira padrão em vez da ultra-angular</button>}</div>}
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <div id={scannerId} className="h-full min-h-[260px] w-full overflow-hidden [&_canvas]:hidden [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
              {status === "IDLE" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#06182C] p-8 text-center text-white"><Camera className="h-12 w-12 text-[#8FB2D2]" /><div><p className="text-base font-black">Câmera pronta para iniciar</p><p className="mt-1 text-xs font-medium text-white/70">Toque abaixo para ativar a leitura em tempo real.</p></div><Button type="button" onClick={() => void startCamera()} className="h-12 bg-white px-7 font-black text-[#173D6E] hover:bg-[#EAF3FB]"><Camera className="mr-2 h-5 w-5" /> Iniciar câmera</Button></div>}
              {status === "STARTING" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#06182C]/90 px-6 text-center text-white"><Loader2 className="h-10 w-10 animate-spin" /><p className="font-black">Iniciando a câmera…</p><p className="text-xs font-semibold text-white/70">{cameraStage}</p></div>}
              {status === "ERROR" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-[#06182C] p-5 text-center text-sm font-bold leading-6 text-white"><XCircle className="h-10 w-10 shrink-0 text-[#F28D98]" /><p>{cameraError}</p>{technicalError && <details className="w-full max-w-xl rounded-lg border border-white/20 bg-black/20 p-3 text-left"><summary className="cursor-pointer text-xs font-black text-[#BFD9F1]">Ver diagnóstico técnico</summary><pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[10px] font-medium leading-4 text-white/80">{technicalError}</pre><button type="button" onClick={() => void navigator.clipboard?.writeText(technicalError)} className="mt-2 text-xs font-black text-white underline">Copiar diagnóstico</button></details>}<Button type="button" onClick={() => void startCamera()} className="h-11 shrink-0 bg-white font-black text-[#173D6E] hover:bg-[#EAF3FB]"><Camera className="mr-2 h-4 w-4" /> Tentar novamente</Button></div>}
              {(status === "SEARCHING" || status === "READ" || status === "DUPLICATE" || status === "WAITING") && <div className="pointer-events-none absolute inset-x-[8%] top-1/2 h-0.5 bg-[#E30613] shadow-[0_0_10px_#E30613]" />}
            </div>
            {status !== "IDLE" && <div className={`m-3 flex shrink-0 items-start gap-3 rounded-xl border px-3 py-2.5 text-xs font-bold sm:text-sm ${status === "READ" ? "border-[#5CB890] bg-[#EAF7F1] text-[#126245]" : status === "DUPLICATE" || status === "WAITING" ? "border-[#E2B964] bg-[#FFF7E5] text-[#7A5210]" : status === "ERROR" ? "border-[#E4A4AC] bg-[#FFF0F1] text-[#A51E2D]" : "border-[#75A3CD] bg-[#EAF3FB] text-[#194E82]"}`}>{status === "STARTING" ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : status === "READ" ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : status === "ERROR" ? <XCircle className="h-5 w-5 shrink-0" /> : <ScanLine className="h-5 w-5 shrink-0" />}<div className="min-w-0 flex-1"><p>{statusMessage}</p>{lastCode && <p className="mt-0.5 break-all font-mono text-[11px] opacity-80">Último: {lastCode}</p>}{liveDiagnostic && status !== "ERROR" && <details className="mt-1"><summary className="cursor-pointer text-[10px] underline">Ver estado da câmera</summary><pre className="mt-1 whitespace-pre-wrap break-all font-mono text-[9px] font-medium leading-3 opacity-75">{liveDiagnostic}</pre></details>}</div></div>}
          </div>

          <div className="flex min-h-0 flex-col border-t border-[#DCE6EF] bg-[#F6F8FB] lg:border-l lg:border-t-0">
            <div className="flex shrink-0 items-center justify-between border-b border-[#DCE6EF] px-4 py-3"><div><h3 className="text-sm font-black text-[#173D6E]">Caixas coletadas</h3><p className="text-[11px] font-medium text-[#60758A]">Você pode retirar uma leitura incorreta.</p></div>{codes.length > 0 && <button type="button" onClick={() => { collectedRef.current.clear(); setCodes([]); }} className="text-xs font-black text-[#B42332]">Limpar</button>}</div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 sm:p-4">{codes.map((code, index) => <div key={code} className="flex items-center gap-3 rounded-xl border border-[#B9D8C8] bg-white p-3 shadow-sm"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E4F4EC] text-xs font-black text-[#126245]">{codes.length - index}</span><div className="min-w-0 flex-1"><p className="break-all font-mono text-sm font-black text-[#173D6E]">{code}</p><p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-[#16805B]">Leitura confirmada</p></div><button type="button" onClick={() => removeCode(code)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4B8BE] text-[#B42332]" aria-label={`Retirar código ${code}`}><Trash2 className="h-4 w-4" /></button></div>)}{!codes.length && <div className="flex h-full min-h-28 items-center justify-center rounded-xl border border-dashed border-[#BFCEDD] bg-white p-6 text-center text-xs font-semibold leading-5 text-[#60758A]">A lista será preenchida automaticamente a cada leitura.</div>}</div>
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-[#DCE6EF] bg-white p-3 sm:flex sm:justify-end sm:px-6 sm:py-4"><Button type="button" variant="outline" disabled={saving} onClick={() => void discard()} className="h-12 rounded-xl border-[#9CB1C4] font-black text-[#526A82]">Sair sem salvar</Button><Button type="button" disabled={!codes.length || saving} onClick={() => void finish()} className="h-12 rounded-xl bg-[#167451] px-7 font-black hover:bg-[#126245]">{saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="mr-2 h-5 w-5" />} Concluir {codes.length ? `(${codes.length})` : ""}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

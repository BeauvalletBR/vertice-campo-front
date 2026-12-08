import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserCodeReader, BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { Camera, CheckCircle2, Loader2, Minus, Plus, ScanLine, Trash2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { qualidadeApi } from "@/services/qualidade";

interface BarcodeScannerDialogProps {
  open: boolean;
  saving?: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (values: string[]) => Promise<boolean>;
  onValidateCode?: (value: string) => Promise<{ accepted: boolean; message?: string }>;
}

type ScannerStatus = "IDLE" | "STARTING" | "SEARCHING" | "READ" | "DUPLICATE" | "INVALID" | "WAITING" | "ERROR";
type CameraOption = { id: string; label: string };
type ZoomCapability = { min: number; max: number; step?: number };

const isIPhoneDevice = () => /iPhone|iPod/i.test(navigator.userAgent);

const chooseBestCamera = (cameras: MediaDeviceInfo[], preferUltraWide = false) => {
  const ranked = cameras
    .filter((camera) => Boolean(camera.label?.trim()))
    .map((camera, index) => {
      const label = (camera.label || "").toLowerCase();
      let score = -index;
      if (/traseira|back|rear|environment/.test(label)) score += 100;
      if (/frontal|front|user/.test(label)) score -= 200;
      if (/grande-angular|wide angle|wide-angle/.test(label)) score += 30;
      if (/ultra|0[,.]5|ultrawide|ultra-wide/.test(label)) score += preferUltraWide ? 220 : -90;
      if (/dupla|dual/.test(label)) score -= 55;
      if (/tele|macro|depth|profundidade/.test(label)) score -= 45;
      if (/^câmera grande-angular traseira$|^back camera$|camera2 0.*back/.test(label)) score += 60;
      return { camera, score };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0] && ranked[0].score > 0 ? ranked[0].camera : undefined;
};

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
  BarcodeFormat.CODE_128,
  BarcodeFormat.ITF,
  BarcodeFormat.CODE_39,
];

export function BarcodeScannerDialog({ open, saving = false, onOpenChange, onComplete, onValidateCode }: BarcodeScannerDialogProps) {
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const autoCameraSwitchRef = useRef(false);
  const collectedRef = useRef<Set<string>>(new Set());
  const lastReadRef = useRef(Date.now());
  const statusTimerRef = useRef<number | null>(null);
  const validatingRef = useRef(false);
  const videoHealthTimerRef = useRef<number | null>(null);
  const supplementalScanTimerRef = useRef<number | null>(null);
  const supplementalScanBusyRef = useRef(false);
  const supplementalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastAcceptedRef = useRef<{ value: string; at: number }>({ value: "", at: 0 });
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
  const [zoomCapability, setZoomCapability] = useState<ZoomCapability | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rejectedMessage, setRejectedMessage] = useState("");

  const scheduleSearching = useCallback(() => {
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatus("SEARCHING"), 1100);
  }, []);

  const registerCode = useCallback((rawValue: string) => {
    const value = rawValue.trim();
    if (!value) return;
    const now = Date.now();
    lastReadRef.current = now;
    setLastCode(value);
    if (value === lastAcceptedRef.current.value && now - lastAcceptedRef.current.at < 1800) return;
    if (!/^\d{1,14}$/.test(value)) {
      setStatus("INVALID");
      if (navigator.vibrate) navigator.vibrate([100, 60, 100]);
      scheduleSearching();
      return;
    }
    if (collectedRef.current.has(value)) {
      setStatus("DUPLICATE");
      if (navigator.vibrate) navigator.vibrate([70, 50, 70]);
      scheduleSearching();
      return;
    }
    const accept = () => {
      lastAcceptedRef.current = { value, at: Date.now() };
      collectedRef.current.add(value);
      setCodes((current) => [value, ...current]);
      setRejectedMessage("");
      setStatus("READ");
      if (navigator.vibrate) navigator.vibrate(80);
      scheduleSearching();
    };
    const automaticValidator = window.location.pathname.endsWith("/qualidade/bloqueio-qualidade")
      ? async (code: string) => {
          const item = await qualidadeApi.validarCaixaBloqueio(code);
          if (item.situacao === "NAO_ENCONTRADA") return { accepted: false, message: `A caixa ${code} não está disponível no estoque.` };
          if (item.situacao === "BLOQUEADA") return { accepted: false, message: `A caixa ${code} já está no bloqueio nº ${item.seq_bloqueio}.` };
          return { accepted: true };
        }
      : window.location.pathname.endsWith("/qualidade/desbloqueio-qualidade")
        ? async (code: string) => {
            const item = await qualidadeApi.validarCaixaDesbloqueio(code);
            return item.apta
              ? { accepted: true }
              : { accepted: false, message: `A caixa ${code} não está bloqueada.` };
          }
        : undefined;
    const validator = onValidateCode || automaticValidator;
    if (!validator) {
      accept();
      return;
    }
    if (validatingRef.current) return;
    validatingRef.current = true;
    void validator(value)
      .then((result) => {
        if (result.accepted) accept();
        else {
          setRejectedMessage(result.message || "Esta caixa não está apta para a operação.");
          setStatus("INVALID");
          if (navigator.vibrate) navigator.vibrate([100, 60, 100]);
          scheduleSearching();
        }
      })
      .catch((error) => {
        setRejectedMessage(error instanceof Error ? error.message : "Não foi possível validar esta caixa.");
        setStatus("INVALID");
        scheduleSearching();
      })
      .finally(() => { validatingRef.current = false; });
  }, [onValidateCode, scheduleSearching]);

  const stopReader = useCallback(async () => {
    if (supplementalScanTimerRef.current) {
      window.clearInterval(supplementalScanTimerRef.current);
      supplementalScanTimerRef.current = null;
    }
    supplementalScanBusyRef.current = false;
    if (videoHealthTimerRef.current) {
      window.clearTimeout(videoHealthTimerRef.current);
      videoHealthTimerRef.current = null;
    }
    const controls = controlsRef.current;
    controlsRef.current = null;
    readerRef.current = null;
    videoTrackRef.current = null;
    setZoomCapability(null);
    try {
      controls?.stop();
    } catch {
      // A câmera pode já ter sido encerrada pelo navegador.
    }
    const video = videoRef.current;
    if (video?.srcObject instanceof MediaStream) {
      video.srcObject.getTracks().forEach((track) => track.stop());
    }
    if (video) {
      video.pause();
      video.srcObject = null;
      video.removeAttribute("src");
      video.load();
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
    if (readerRef.current || controlsRef.current) await stopReader();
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
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);
      hints.set(DecodeHintType.TRY_HARDER, true);
      const reader = new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 45,
        delayBetweenScanSuccess: 650,
        tryPlayVideoTimeout: 8000,
      });
      const supplementalReader = new BrowserMultiFormatReader(hints);
      readerRef.current = reader;
      const video = videoRef.current;
      if (!video) throw new DOMException("O elemento de vídeo não está disponível.", "VideoElementMissing");

      const constraints: MediaStreamConstraints = {
        audio: false,
        video: requestedDeviceId
          ? { deviceId: { exact: requestedDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } }
          : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } },
      };
      const startPromise = reader.decodeFromConstraints(
        constraints,
        video,
        (result) => {
          if (result) registerCode(result.getText());
        },
      );
      void startPromise.then((lateControls) => {
        if (!startTimedOut) return;
        try { lateControls.stop(); } catch { /* tentativa atrasada já encerrada */ }
      }).catch(() => undefined);
      const timeoutPromise = new Promise<never>((_, reject) => {
        startTimeout = window.setTimeout(() => {
          startTimedOut = true;
          reject(new DOMException("A solicitação da câmera não respondeu em 18 segundos.", "CameraStartTimeout"));
        }, 18000);
      });
      const controls = await Promise.race([startPromise, timeoutPromise]);
      controlsRef.current = controls;
      startFinished = true;
      if (startTimeout) window.clearTimeout(startTimeout);
      setCameraStage("Câmera aberta. Preparando a leitura…");
      const cameras = await BrowserCodeReader.listVideoInputDevices().catch(() => []);
      setDevices(cameras.map((camera) => ({ id: camera.deviceId, label: camera.label })));
      const track = video.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : null;
      videoTrackRef.current = track;
      const settings = track?.getSettings();
      if (track) {
        try {
          const capabilities = track.getCapabilities() as MediaTrackCapabilities & { focusMode?: string[]; zoom?: ZoomCapability };
          const extendedSettings = settings as MediaTrackSettings & { zoom?: number };
          if (capabilities.focusMode?.includes("continuous")) {
            await track.applyConstraints({
              advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
            });
          }
          if (capabilities.zoom && capabilities.zoom.max > capabilities.zoom.min) {
            setZoomCapability(capabilities.zoom);
            setZoom(extendedSettings.zoom ?? capabilities.zoom.min);
          }
        } catch {
          // Foco manual não é exposto em todos os navegadores; a leitura continua normalmente.
        }
      }
      const active = settings?.deviceId;
      if (active) setDeviceId(active);
      const activeCamera = cameras.find((camera) => camera.deviceId === active);
      const bestCamera = chooseBestCamera(cameras, isIPhoneDevice());
      const activeIsUltraWide = /ultra|0[,.]5|ultrawide|ultra-wide/i.test(activeCamera?.label || "");
      if (bestCamera && bestCamera.deviceId !== active && (!requestedDeviceId || activeIsUltraWide)) {
        setRecommendedDeviceId(bestCamera.deviceId);
      }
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

      const supplementalCanvas = supplementalCanvasRef.current || document.createElement("canvas");
      supplementalCanvasRef.current = supplementalCanvas;
      supplementalScanTimerRef.current = window.setInterval(() => {
        if (
          supplementalScanBusyRef.current
          || validatingRef.current
          || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
          || !video.videoWidth
          || !video.videoHeight
        ) return;
        supplementalScanBusyRef.current = true;
        try {
          // Segunda tentativa em uma região central ampla. Ela ajuda quando o
          // leitor contínuo não encontra o código nas primeiras varreduras,
          // sem exigir alinhamento exato com a linha vermelha.
          const sourceX = Math.round(video.videoWidth * 0.02);
          const sourceY = Math.round(video.videoHeight * 0.28);
          const sourceWidth = Math.round(video.videoWidth * 0.96);
          const sourceHeight = Math.round(video.videoHeight * 0.44);
          supplementalCanvas.width = Math.min(1600, sourceWidth);
          supplementalCanvas.height = Math.max(260, Math.round(supplementalCanvas.width * (sourceHeight / sourceWidth)));
          const context = supplementalCanvas.getContext("2d", { alpha: false });
          if (!context) return;
          context.drawImage(
            video,
            sourceX,
            sourceY,
            sourceWidth,
            sourceHeight,
            0,
            0,
            supplementalCanvas.width,
            supplementalCanvas.height,
          );
          const result = supplementalReader.decodeFromCanvas(supplementalCanvas);
          if (result) registerCode(result.getText());
        } catch {
          // Continua usando a leitura em tempo real do vídeo.
        } finally {
          supplementalScanBusyRef.current = false;
        }
      }, 320);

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
  }, [registerCode, stopReader]);

  useEffect(() => {
    if (!open || !recommendedDeviceId || autoCameraSwitchRef.current) return;
    autoCameraSwitchRef.current = true;
    window.localStorage.setItem("quality-preferred-camera", recommendedDeviceId);
    const timer = window.setTimeout(() => void startCamera(recommendedDeviceId), 150);
    return () => window.clearTimeout(timer);
  }, [open, recommendedDeviceId, startCamera]);

  useEffect(() => {
    if (open) {
      autoCameraSwitchRef.current = false;
      collectedRef.current = new Set();
      lastAcceptedRef.current = { value: "", at: 0 };
      setCodes([]);
      setLastCode("");
      setCameraError("");
      setTechnicalError("");
      setCameraStage("");
      setDevices([]);
      setDeviceId("");
      setRecommendedDeviceId("");
      setLiveDiagnostic("");
      setZoomCapability(null);
      setZoom(1);
      setRejectedMessage("");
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

  const changeZoom = async (direction: -1 | 1) => {
    const track = videoTrackRef.current;
    if (!track || !zoomCapability) return;
    const step = Math.max(zoomCapability.step || 0.1, 0.1);
    const next = Math.min(zoomCapability.max, Math.max(zoomCapability.min, zoom + step * direction));
    try {
      await track.applyConstraints({ advanced: [{ zoom: next } as MediaTrackConstraintSet] });
      setZoom(next);
    } catch {
      setCameraError("Este navegador não permitiu ajustar o zoom desta câmera.");
    }
  };

  const discard = async () => {
    if (saving) return;
    await stopReader();
    onOpenChange(false);
  };

  const finish = async () => {
    if (!codes.length || saving) return;
    if (codes.some((code) => code.length > 14)) {
      setCameraError("Existe código com mais de 14 caracteres. Retire-o antes de concluir.");
      setStatus("ERROR");
      return;
    }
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
        : status === "DUPLICATE" ? `O código ${lastCode} já está na lista e não foi adicionado novamente.`
      : status === "INVALID" ? (rejectedMessage || "Código ignorado: aceite somente números, com no máximo 14 dígitos.")
          : status === "WAITING" ? "Ainda não consegui ler. Afaste para 15–25 cm, mantenha nítido e evite reflexos."
            : cameraError;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && void discard()}>
      <DialogContent className="flex h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-6xl flex-col overflow-hidden rounded-2xl border-0 p-0 sm:h-[min(820px,calc(100dvh-2rem))]">
        <DialogHeader className="shrink-0 border-b border-[#DCE6EF] px-3 py-2 sm:px-5 sm:py-3">
          <div className="flex items-start justify-between gap-3 pr-8">
            <DialogTitle className="flex items-center gap-2 text-base font-black text-[#173D6E] sm:text-lg"><Camera className="h-5 w-5" /> Escanear caixas</DialogTitle>
            <DialogDescription className="sr-only">Leitor de códigos de barras das caixas.</DialogDescription>
            <div className="shrink-0 rounded-lg bg-[#173D6E] px-3 py-1.5 text-center text-white"><strong className="block text-lg font-black leading-none">{codes.length}</strong><span className="text-[8px] font-bold uppercase tracking-wider">coletadas</span></div>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(380px,58dvh)_minmax(120px,1fr)] lg:grid-cols-[minmax(0,1.45fr)_minmax(310px,.75fr)] lg:grid-rows-1">
          <div className="flex min-h-0 flex-col bg-[#06182C]">
            {(devices.length > 1 || zoomCapability) && (
              <div className="shrink-0 border-b border-white/15 bg-[#0C2744] p-3">
                <div className="mb-1 flex items-center justify-between gap-3">
                  <label className="block text-[9px] font-black uppercase tracking-wider text-white/70">Câmera</label>
                  {zoomCapability && (
                    <div className="flex items-center gap-1 rounded-lg border border-white/20 bg-[#06182C] p-0.5 text-white">
                      <button type="button" onClick={() => void changeZoom(-1)} disabled={zoom <= zoomCapability.min} className="flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35" aria-label="Diminuir zoom"><Minus className="h-3.5 w-3.5" /></button>
                      <span className="min-w-9 text-center text-[10px] font-black">{zoom.toFixed(1)}×</span>
                      <button type="button" onClick={() => void changeZoom(1)} disabled={zoom >= zoomCapability.max} className="flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-35" aria-label="Aumentar zoom"><Plus className="h-3.5 w-3.5" /></button>
                    </div>
                  )}
                </div>
                {devices.length > 1 && (
                  <select value={deviceId} onChange={(event) => void changeCamera(event.target.value)} className="h-10 w-full rounded-lg border border-white/20 bg-[#173D6E] px-3 text-sm font-bold text-white outline-none">
                    {devices.map((device, index) => <option key={device.id} value={device.id}>{device.label || `Câmera ${index + 1}`}</option>)}
                  </select>
                )}
                {recommendedDeviceId && (
                  <button type="button" onClick={() => void changeCamera(recommendedDeviceId)} className="mt-2 w-full rounded-lg border border-[#F0C36D] bg-[#FFF4D6] px-3 py-2 text-xs font-black text-[#6E4A08]">
                    {isIPhoneDevice() ? "Usar câmera ultra-angular traseira — padrão no iPhone" : "Usar câmera traseira padrão — melhor foco"}
                  </button>
                )}
              </div>
            )}
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <video ref={videoRef} autoPlay muted playsInline className="h-full min-h-0 w-full bg-[#06182C] object-cover" />
              {status === "IDLE" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#06182C] p-8 text-center text-white"><Camera className="h-12 w-12 text-[#8FB2D2]" /><div><p className="text-base font-black">Câmera pronta para iniciar</p><p className="mt-1 text-xs font-medium text-white/70">Toque abaixo para ativar a leitura em tempo real.</p></div><Button type="button" onClick={() => void startCamera()} className="h-12 bg-white px-7 font-black text-[#173D6E] hover:bg-[#EAF3FB]"><Camera className="mr-2 h-5 w-5" /> Iniciar câmera</Button></div>}
              {status === "STARTING" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#06182C]/90 px-6 text-center text-white"><Loader2 className="h-10 w-10 animate-spin" /><p className="font-black">Iniciando a câmera…</p><p className="text-xs font-semibold text-white/70">{cameraStage}</p></div>}
              {status === "ERROR" && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-[#06182C] p-5 text-center text-sm font-bold leading-6 text-white"><XCircle className="h-10 w-10 shrink-0 text-[#F28D98]" /><p>{cameraError}</p>{technicalError && <details className="w-full max-w-xl rounded-lg border border-white/20 bg-black/20 p-3 text-left"><summary className="cursor-pointer text-xs font-black text-[#BFD9F1]">Ver diagnóstico técnico</summary><pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[10px] font-medium leading-4 text-white/80">{technicalError}</pre><button type="button" onClick={() => void navigator.clipboard?.writeText(technicalError)} className="mt-2 text-xs font-black text-white underline">Copiar diagnóstico</button></details>}<Button type="button" onClick={() => void startCamera()} className="h-11 shrink-0 bg-white font-black text-[#173D6E] hover:bg-[#EAF3FB]"><Camera className="mr-2 h-4 w-4" /> Tentar novamente</Button></div>}
              {(status === "SEARCHING" || status === "READ" || status === "DUPLICATE" || status === "WAITING") && <div className="pointer-events-none absolute inset-x-[8%] top-1/2 h-14 -translate-y-1/2"><div className="absolute inset-x-0 top-1/2 h-0.5 bg-[#E30613] shadow-[0_0_10px_#E30613]" /></div>}
            </div>
            {status !== "IDLE" && <div className={`m-2 flex shrink-0 items-start gap-2 rounded-lg border px-3 py-2 text-[11px] font-bold sm:text-xs ${status === "READ" ? "border-[#5CB890] bg-[#EAF7F1] text-[#126245]" : status === "INVALID" || status === "ERROR" ? "border-[#E4A4AC] bg-[#FFF0F1] text-[#A51E2D]" : status === "DUPLICATE" || status === "WAITING" ? "border-[#E2B964] bg-[#FFF7E5] text-[#7A5210]" : "border-[#75A3CD] bg-[#EAF3FB] text-[#194E82]"}`}>{status === "STARTING" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : status === "READ" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : status === "INVALID" || status === "ERROR" ? <XCircle className="h-4 w-4 shrink-0" /> : <ScanLine className="h-4 w-4 shrink-0" />}<div className="min-w-0 flex-1"><p>{statusMessage}</p>{lastCode && <p className="mt-0.5 break-all font-mono text-[10px] opacity-80">Último: {lastCode}</p>}{liveDiagnostic && status !== "ERROR" && <details className="mt-1"><summary className="cursor-pointer text-[9px] underline">Diagnóstico</summary><pre className="mt-1 whitespace-pre-wrap break-all font-mono text-[9px] font-medium leading-3 opacity-75">{liveDiagnostic}</pre></details>}</div></div>}
          </div>

          <div className="flex min-h-0 flex-col border-t border-[#DCE6EF] bg-[#F6F8FB] lg:border-l lg:border-t-0">
            <div className="flex shrink-0 items-center justify-between border-b border-[#DCE6EF] px-3 py-2"><h3 className="text-sm font-black text-[#173D6E]">Caixas coletadas ({codes.length})</h3>{codes.length > 0 && <button type="button" onClick={() => { collectedRef.current.clear(); setCodes([]); }} className="text-xs font-black text-[#B42332]">Limpar</button>}</div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2 sm:p-3">{codes.map((code, index) => <div key={code} className="flex items-center gap-2 rounded-lg border border-[#B9D8C8] bg-white p-2 shadow-sm"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E4F4EC] text-[11px] font-black text-[#126245]">{codes.length - index}</span><p className="min-w-0 flex-1 break-all font-mono text-sm font-black text-[#173D6E]">{code}</p><button type="button" onClick={() => removeCode(code)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4B8BE] text-[#B42332]" aria-label={`Retirar código ${code}`}><Trash2 className="h-4 w-4" /></button></div>)}{!codes.length && <div className="flex h-full min-h-20 items-center justify-center rounded-xl border border-dashed border-[#BFCEDD] bg-white p-4 text-center text-xs font-semibold text-[#60758A]">Nenhuma caixa coletada.</div>}</div>
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-[#DCE6EF] bg-white p-3 sm:flex sm:justify-end sm:px-6 sm:py-4"><Button type="button" variant="outline" disabled={saving} onClick={() => void discard()} className="h-12 rounded-xl border-[#9CB1C4] font-black text-[#526A82]">Sair sem salvar</Button><Button type="button" disabled={!codes.length || saving} onClick={() => void finish()} className="h-12 rounded-xl bg-[#167451] px-7 font-black hover:bg-[#126245]">{saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="mr-2 h-5 w-5" />} Concluir {codes.length ? `(${codes.length})` : ""}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

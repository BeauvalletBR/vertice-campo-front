import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Clock3,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UnlockKeyhole,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { BarcodeScannerDialog } from "@/components/quality/BarcodeScannerDialog";
import {
  qualidadeApi,
  type QualidadeBuscaResultado,
  type QualidadeFormaProducao,
  type QualidadeLoteBloqueado,
} from "@/services/qualidade";

const localDateParts = () => {
  const now = new Date();
  return {
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
    time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
  };
};

const formatInputDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
};

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Não foi possível concluir a operação.";

function OperationalNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-[#B7CDE2] bg-[#EDF5FC] px-3 py-3 text-[11px] font-semibold leading-5 text-[#31597D] sm:px-4 sm:text-xs">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1B58A0]" />
      <span>{children}</span>
    </div>
  );
}

function PageHeading({ mode }: { mode: "bloqueio" | "desbloqueio" }) {
  const blocking = mode === "bloqueio";
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#52708E]">Qualidade · Detector de metais</p>
      <div className="flex items-start gap-3 sm:items-center">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11 ${blocking ? "bg-[#FDEBEC] text-[#C52233]" : "bg-[#E8F4EE] text-[#167451]"}`}>
          {blocking ? <LockKeyhole className="h-5 w-5 sm:h-6 sm:w-6" /> : <UnlockKeyhole className="h-5 w-5 sm:h-6 sm:w-6" />}
        </div>
        <div>
          <h1 className="text-xl font-black tracking-tight text-[#173D6E] sm:text-3xl">{blocking ? "Bloqueio Produção" : "Desbloqueio Produção"}</h1>
          <p className="mt-0.5 text-xs font-medium leading-5 text-[#60758A] sm:text-sm">
            {blocking ? "Bloqueie todas as caixas registradas na hora anterior ao horário informado." : "Libere as caixas bloqueadas pela Qualidade após a análise."}
          </p>
        </div>
      </div>
    </div>
  );
}

function ProductionToggle({ value, onChange }: { value: QualidadeFormaProducao; onChange: (value: QualidadeFormaProducao) => void }) {
  return (
    <div className="grid h-12 grid-cols-2 rounded-xl border border-[#C8D6E4] bg-[#F3F6F9] p-1">
      {([1, 3] as const).map((item) => (
        <button key={item} type="button" onClick={() => onChange(item)} className={`rounded-lg px-4 py-2 text-sm font-black transition-colors ${value === item ? "bg-[#173D6E] text-white shadow-sm" : "text-[#526A82] hover:bg-white"}`}>
          {item === 1 ? "Desossa" : "Miúdos"}
        </button>
      ))}
    </div>
  );
}

export function BloqueioProducao() {
  const initial = useMemo(localDateParts, []);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [production, setProduction] = useState<QualidadeFormaProducao>(1);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<QualidadeBuscaResultado | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [alreadyBlockedOpen, setAlreadyBlockedOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<"JANELA" | "MANUAL">("JANELA");
  const [barcode, setBarcode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerStream, setScannerStream] = useState<MediaStream | null>(null);
  const [cameraOpening, setCameraOpening] = useState(false);

  const dataBase = `${date}T${time}:00`;
  const resetResult = () => setResult(null);

  const searchBoxes = async () => {
    if (!date || !time) {
      toast.error("Informe a data e a hora final do bloqueio.");
      return;
    }
    setLoading(true);
    try {
      const response = await qualidadeApi.buscarCaixas(dataBase, production);
      setResult(response);
      if (response.total_caixas === 0) toast.info("Nenhuma caixa encontrada nessa janela.");
    } catch (error) {
      toast.error(errorMessage(error));
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const performBlock = async (includeReblocked: boolean) => {
    setSaving(true);
    try {
      const response = await qualidadeApi.bloquear({
        dataBase,
        formaProducao: production,
        motivo: reason.trim(),
        incluirDesbloqueadas: includeReblocked,
      });
      setConfirmOpen(false);
      setSuccessMessage(response.message);
      await searchBoxes();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const requestBlock = () => {
    if (!result || result.total_caixas === 0) {
      toast.error("Busque uma janela com caixas antes de bloquear.");
      return;
    }
    if (!reason.trim()) {
      toast.error("Informe o motivo do bloqueio.");
      return;
    }
    if (result.novas === 0 && result.desbloqueadas_antes === 0) {
      toast.info("Todas as caixas encontradas já estão bloqueadas.");
      return;
    }
    if (result.desbloqueadas_antes > 0) setConfirmOpen(true);
    else void performBlock(false);
  };

  const openScanner = async () => {
    if (!reason.trim()) {
      toast.error("Informe o motivo antes de iniciar a leitura das caixas.");
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Este navegador não permite abrir a câmera neste endereço.");
      return;
    }
    setCameraOpening(true);
    let timedOut = false;
    try {
      const request = navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      }).then((stream) => {
        if (timedOut) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("camera-timeout");
        }
        return stream;
      });
      const timeout = new Promise<never>((_, reject) => window.setTimeout(() => {
        timedOut = true;
        reject(new Error("camera-timeout"));
      }, 12000));
      const stream = await Promise.race([request, timeout]);
      setScannerStream(stream);
      setScannerOpen(true);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") toast.error("Permissão da câmera negada. No Safari, abra Ajustes do Site e permita a Câmera.");
      else if (name === "NotFoundError") toast.error("Nenhuma câmera foi encontrada neste aparelho.");
      else toast.error("A câmera não respondeu. Confira a permissão do Safari e tente novamente.");
    } finally {
      setCameraOpening(false);
    }
  };

  const changeScannerOpen = (open: boolean) => {
    setScannerOpen(open);
    if (!open) setScannerStream(null);
  };

  const blockScannedBoxes = async (codes: string[]) => {
    setSaving(true);
    try {
      const response = await qualidadeApi.bloquearCaixas({
        codigosBarra: codes,
        motivo: reason.trim(),
      });
      setSuccessMessage(response.message);
      setBarcode("");
      setReason("");
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const blockSingleBox = async () => {
    const code = barcode.trim();
    if (!code) {
      toast.error("Digite ou escaneie o código de barras.");
      return;
    }
    if (!reason.trim()) {
      toast.error("Informe o motivo do bloqueio.");
      return;
    }
    setSaving(true);
    try {
      const response = await qualidadeApi.bloquearCaixa({
        codigoBarra: code,
        motivo: reason.trim(),
      });
      setSuccessMessage(response.message);
      setBarcode("");
      setReason("");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full bg-[#F3F6F9] px-3 py-4 pb-28 sm:px-6 sm:py-5 md:pb-6 lg:px-8">
      <div className="mx-auto max-w-[1180px] space-y-4 sm:space-y-5">
        <PageHeading mode="bloqueio" />
        <OperationalNotice>{mode === "JANELA" ? "O horário informado é o fim da janela. O sistema busca e bloqueia todas as caixas registradas desde uma hora antes até esse horário." : "O bloqueio manual afeta somente a caixa informada. Digite o código ou use a câmera do celular para escanear a etiqueta."}</OperationalNotice>

        <div className="grid grid-cols-2 rounded-2xl border border-[#C8D6E4] bg-white p-1.5 shadow-sm">
          <button type="button" onClick={() => setMode("JANELA")} className={`flex h-12 items-center justify-center gap-2 rounded-xl text-xs font-black transition sm:text-sm ${mode === "JANELA" ? "bg-[#173D6E] text-white shadow-sm" : "text-[#526A82] hover:bg-[#F3F6F9]"}`}><Clock3 className="h-4 w-4" /> Por horário</button>
          <button type="button" onClick={() => setMode("MANUAL")} className={`flex h-12 items-center justify-center gap-2 rounded-xl text-xs font-black transition sm:text-sm ${mode === "MANUAL" ? "bg-[#173D6E] text-white shadow-sm" : "text-[#526A82] hover:bg-[#F3F6F9]"}`}><Barcode className="h-4 w-4" /> Código de barras</button>
        </div>

        <Card className={`${mode === "JANELA" ? "block" : "hidden"} overflow-hidden rounded-2xl border-[#D8E2EC] shadow-[0_8px_24px_rgba(23,61,110,0.07)]`}>
          <CardHeader className="border-b border-[#E2E9F0] p-4 sm:px-6 sm:pb-4 sm:pt-6"><CardTitle className="flex items-center gap-2 text-base font-black text-[#173D6E]"><Clock3 className="h-5 w-5" /> Ocorrência no detector</CardTitle></CardHeader>
          <CardContent className="space-y-4 p-4 sm:space-y-5 sm:p-6">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-[170px_150px_minmax(230px,1fr)_180px] md:items-end md:gap-4">
              <div className="space-y-2"><Label htmlFor="quality-date" className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Data base</Label><Input id="quality-date" type="date" value={date} onChange={(event) => { setDate(event.target.value); resetResult(); }} className="h-12 rounded-xl border-[#C8D6E4] px-2 text-sm font-bold text-[#173D6E] sm:px-3" /></div>
              <div className="space-y-2"><Label htmlFor="quality-time" className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Hora final</Label><Input id="quality-time" type="time" value={time} onChange={(event) => { setTime(event.target.value); resetResult(); }} className="h-12 rounded-xl border-[#C8D6E4] px-2 text-sm font-bold text-[#173D6E] sm:px-3" /></div>
              <div className="col-span-2 space-y-2 md:col-span-1"><Label className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Produção</Label><ProductionToggle value={production} onChange={(value) => { setProduction(value); resetResult(); }} /></div>
              <Button onClick={() => void searchBoxes()} disabled={loading} className="col-span-2 h-12 rounded-xl bg-[#173D6E] text-sm font-black shadow-sm hover:bg-[#214F83] md:col-span-1">{loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />} Buscar caixas</Button>
            </div>
            <div className="rounded-xl border border-[#B9D2E9] bg-[#EAF4FC] px-3 py-3 text-xs font-bold leading-5 text-[#31597D] sm:px-4 sm:text-sm">
              <span className="block text-[9px] font-black uppercase tracking-widest text-[#52708E] sm:hidden">Janela de bloqueio</span>
              Uma hora antes de {formatInputDate(date)} às {time || "—"} até esse horário · {production === 1 ? "Desossa" : "Miúdos"}
            </div>
            <div className="space-y-2"><Label htmlFor="block-reason" className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Motivo (obrigatório)</Label><Textarea id="block-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Descreva a ocorrência no detector." className="min-h-[104px] resize-y rounded-xl border-[#C8D6E4] text-base sm:min-h-[90px] sm:text-sm" maxLength={1000} /></div>
          </CardContent>
        </Card>

        <Card className={`${mode === "JANELA" ? "block" : "hidden"} overflow-hidden rounded-2xl border-[#D8E2EC] shadow-[0_8px_24px_rgba(23,61,110,0.07)]`}>
          <CardHeader className="p-4 pb-3 sm:px-6 sm:pt-6"><CardTitle className="text-base font-black text-[#173D6E]">Resultado da busca</CardTitle></CardHeader>
          <CardContent className="space-y-4 p-4 pt-0 sm:px-6 sm:pb-6">
            {!result ? (
              <div className="rounded-xl border border-dashed border-[#BFCEDD] bg-[#F8FAFC] px-5 py-10 text-center text-sm font-semibold text-[#60758A]">Informe a janela e clique em “Buscar caixas”.</div>
            ) : (
              <div className="hidden overflow-hidden rounded-xl border border-[#D6E1EB] md:block">
                <Table>
                  <TableHeader className="bg-[#173D6E]"><TableRow className="hover:bg-[#173D6E]"><TableHead className="text-[11px] font-black uppercase text-white">Situação</TableHead><TableHead className="w-28 text-right text-[11px] font-black uppercase text-white">Caixas</TableHead><TableHead className="text-[11px] font-black uppercase text-white">O que acontece</TableHead></TableRow></TableHeader>
                  <TableBody>
                    <TableRow><TableCell><Badge className="border-0 bg-[#E8F1FB] text-[#194E82] hover:bg-[#E8F1FB]">Novas</Badge></TableCell><TableCell className="text-right font-black text-[#173D6E]">{result.novas}</TableCell><TableCell className="font-medium text-[#526A82]">Serão inseridas com status bloqueado</TableCell></TableRow>
                    <TableRow><TableCell><Badge className="border-0 bg-[#E8F4EE] text-[#167451] hover:bg-[#E8F4EE]">Desbloqueadas antes</Badge></TableCell><TableCell className="text-right font-black text-[#173D6E]">{result.desbloqueadas_antes}</TableCell><TableCell className="font-medium text-[#526A82]">Você decidirá se deseja bloquear novamente</TableCell></TableRow>
                    <TableRow className={result.ja_bloqueadas > 0 ? "cursor-pointer hover:bg-[#FFF6F5]" : undefined} onClick={() => result.ja_bloqueadas > 0 && setAlreadyBlockedOpen(true)}><TableCell><Badge className="border-0 bg-[#FDEBEC] text-[#B42332] hover:bg-[#FDEBEC]">Já bloqueadas</Badge></TableCell><TableCell className="text-right font-black text-[#173D6E]">{result.ja_bloqueadas}</TableCell><TableCell className="font-medium text-[#526A82]">Ignoradas, pois já estão com status bloqueado{result.ja_bloqueadas > 0 ? ". Clique para conferir" : ""}</TableCell></TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
            {result && (
              <div className="grid gap-2.5 md:hidden">
                <div className="flex items-center justify-between rounded-xl border border-[#C6D8EA] bg-[#EFF5FB] p-3.5">
                  <div><p className="text-xs font-black text-[#194E82]">Caixas novas</p><p className="mt-0.5 text-[11px] font-medium text-[#60758A]">Serão bloqueadas agora</p></div>
                  <strong className="text-2xl font-black text-[#173D6E]">{result.novas}</strong>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[#B9DCCB] bg-[#EDF7F2] p-3.5">
                  <div><p className="text-xs font-black text-[#167451]">Desbloqueadas antes</p><p className="mt-0.5 text-[11px] font-medium text-[#60758A]">Pedirá confirmação</p></div>
                  <strong className="text-2xl font-black text-[#146447]">{result.desbloqueadas_antes}</strong>
                </div>
                <button type="button" disabled={result.ja_bloqueadas === 0} onClick={() => setAlreadyBlockedOpen(true)} className="flex items-center justify-between rounded-xl border border-[#E7C4C8] bg-[#FFF2F3] p-3.5 text-left disabled:cursor-default">
                  <div><p className="text-xs font-black text-[#B42332]">Já bloqueadas</p><p className="mt-0.5 text-[11px] font-medium text-[#60758A]">{result.ja_bloqueadas ? "Toque para conferir" : "Nenhuma nesta janela"}</p></div>
                  <strong className="text-2xl font-black text-[#B42332]">{result.ja_bloqueadas}</strong>
                </button>
                <div className="rounded-xl bg-[#173D6E] px-4 py-3 text-center text-xs font-bold text-white">Total encontrado: {result.total_caixas} caixas</div>
              </div>
            )}
            <div className="hidden gap-3 border-t border-[#E1E8EF] pt-4 md:flex md:items-center md:justify-between"><p className="text-xs font-semibold text-[#71869A]">{result ? `${result.total_caixas} caixa(s) encontrada(s) na janela.` : "A busca não altera nenhum dado."}</p><Button onClick={requestBlock} disabled={!result || result.total_caixas === 0 || (result.novas === 0 && result.desbloqueadas_antes === 0) || saving} className="bg-[#C52233] px-8 font-black hover:bg-[#A91C2B]">{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LockKeyhole className="mr-2 h-4 w-4" />} Bloquear tudo</Button></div>
          </CardContent>
        </Card>

        {mode === "MANUAL" && (
          <Card className="overflow-hidden rounded-2xl border-[#B8CDE2] shadow-[0_8px_24px_rgba(23,61,110,0.08)]">
            <CardHeader className="border-b border-[#E2E9F0] p-4 sm:p-6 sm:pb-4">
              <CardTitle className="flex items-center gap-2 text-base font-black text-[#173D6E]"><Barcode className="h-5 w-5" /> Bloquear uma caixa</CardTitle>
              <p className="text-xs font-medium leading-5 text-[#60758A]">O sistema localizará a caixa no estoque e identificará automaticamente se ela pertence à Desossa ou aos Miúdos.</p>
            </CardHeader>
            <CardContent className="space-y-5 p-4 sm:p-6">
              <div className="space-y-2">
                <Label htmlFor="manual-barcode" className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Código de barras da caixa</Label>
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Input id="manual-barcode" value={barcode} onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void blockSingleBox(); }} inputMode="text" autoComplete="off" placeholder="Digite ou use a câmera" className="h-12 rounded-xl border-[#9FB7CE] text-base font-black tracking-wide text-[#173D6E]" />
                  <Button type="button" variant="outline" disabled={cameraOpening} onClick={() => void openScanner()} className="h-12 rounded-xl border-[#1B58A0] px-5 font-black text-[#1B58A0] hover:bg-[#EDF4FA]">{cameraOpening ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Camera className="mr-2 h-5 w-5" />} {cameraOpening ? "Solicitando câmera…" : "Abrir leitura contínua"}</Button>
                </div>
              </div>
              <div className="rounded-xl border border-[#B9D2E9] bg-[#EAF4FC] px-3 py-3 text-xs font-semibold leading-5 text-[#31597D]">
                A caixa precisa existir no estoque da produção. O sistema não permite bloquear duas vezes o mesmo código.
              </div>
              <div className="space-y-2">
                <Label htmlFor="manual-reason" className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Motivo do bloqueio (obrigatório)</Label>
                <Textarea id="manual-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explique por que esta caixa precisa ser bloqueada." className="min-h-[120px] resize-y rounded-xl border-[#C8D6E4] text-base sm:text-sm" maxLength={1000} />
              </div>
              <div className="hidden justify-end border-t border-[#E1E8EF] pt-4 md:flex">
                <Button onClick={() => void blockSingleBox()} disabled={saving || !barcode.trim()} className="h-11 bg-[#C52233] px-8 font-black hover:bg-[#A91C2B]">{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LockKeyhole className="mr-2 h-4 w-4" />} Bloquear esta caixa</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#D5E0EA] bg-white/95 p-3 shadow-[0_-8px_24px_rgba(23,61,110,0.12)] backdrop-blur md:hidden">
        <Button onClick={mode === "JANELA" ? requestBlock : () => void blockSingleBox()} disabled={mode === "JANELA" ? (!result || result.total_caixas === 0 || (result.novas === 0 && result.desbloqueadas_antes === 0) || saving) : (saving || !barcode.trim())} className="h-12 w-full rounded-xl bg-[#C52233] text-sm font-black shadow-sm hover:bg-[#A91C2B]">
          {saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <LockKeyhole className="mr-2 h-5 w-5" />}
          {mode === "MANUAL" ? "Bloquear esta caixa" : result ? `Bloquear ${result.novas + result.desbloqueadas_antes} caixa(s)` : "Bloquear caixas"}
        </Button>
      </div>

      <BarcodeScannerDialog open={scannerOpen} initialStream={scannerStream} saving={saving} onOpenChange={changeScannerOpen} onComplete={blockScannedBoxes} />

      <Dialog open={confirmOpen} onOpenChange={(open) => !saving && setConfirmOpen(open)}><DialogContent className="w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border-0 p-0"><div className="border-b border-[#E1E8EF] px-5 py-5 sm:px-6"><DialogHeader><DialogTitle className="flex items-center gap-3 text-lg font-black text-[#173D6E] sm:text-xl"><AlertTriangle className="h-6 w-6 shrink-0 text-[#C52233]" /> Bloquear novamente?</DialogTitle><DialogDescription className="pt-2 text-sm leading-6 text-[#526A82]"><strong>{result?.desbloqueadas_antes || 0} caixas</strong> já foram bloqueadas e depois desbloqueadas. Deseja incluí-las novamente neste bloqueio?</DialogDescription></DialogHeader></div><DialogFooter className="grid gap-2 px-5 pb-5 sm:flex sm:px-6 sm:pb-6 sm:justify-end"><Button variant="outline" disabled={saving || !result?.novas} onClick={() => void performBlock(false)} className="h-11 font-bold">Não, só as novas</Button><Button disabled={saving} onClick={() => void performBlock(true)} className="h-11 bg-[#C52233] font-black hover:bg-[#A91C2B]">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Sim, bloquear novamente</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={alreadyBlockedOpen} onOpenChange={setAlreadyBlockedOpen}><DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-lg font-black text-[#C52233]"><ShieldAlert className="h-5 w-5 shrink-0" /> Caixas já bloqueadas</DialogTitle><DialogDescription className="pt-2 leading-6 text-[#526A82]"><strong>{result?.ja_bloqueadas || 0} caixas</strong> já estão bloqueadas. O bloqueio mais recente encontrado é de <strong>{formatDateTime(result?.ultimo_bloqueio)}</strong>. Elas permanecem bloqueadas sem gerar duplicidade.</DialogDescription></DialogHeader><DialogFooter><Button onClick={() => setAlreadyBlockedOpen(false)} className="h-11 w-full bg-[#173D6E] font-bold hover:bg-[#214F83] sm:w-auto">OK</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={Boolean(successMessage)} onOpenChange={(open) => !open && setSuccessMessage(null)}><DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-lg font-black text-[#167451]"><CheckCircle2 className="h-6 w-6 shrink-0" /> Bloqueio concluído</DialogTitle><DialogDescription className="pt-2 leading-6 text-[#526A82]">{successMessage}</DialogDescription></DialogHeader><DialogFooter><Button onClick={() => setSuccessMessage(null)} className="h-11 w-full bg-[#173D6E] font-bold hover:bg-[#214F83] sm:w-auto">Entendi</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}

const loteId = (lote: QualidadeLoteBloqueado) => `${lote.data_base_bloqueio}|${lote.forma_producao}|${lote.codigo_barra_interno || "JANELA"}`;

export function DesbloqueioProducao() {
  const [rows, setRows] = useState<QualidadeLoteBloqueado[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<QualidadeLoteBloqueado | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await qualidadeApi.listarBloqueios();
      setRows(response.lotes);
      setSelected((current) => new Set([...current].filter((id) => response.lotes.some((row) => loteId(row) === id))));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedRows = rows.filter((row) => selected.has(loteId(row)));
  const totalBoxes = selectedRows.reduce((total, row) => total + row.caixas_bloqueadas, 0);
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const toggle = (id: string, checked: boolean) => setSelected((current) => { const next = new Set(current); if (checked) next.add(id); else next.delete(id); return next; });

  const requestUnlock = () => {
    if (selectedRows.length === 0) return toast.error("Selecione ao menos um bloqueio.");
    if (!reason.trim()) return toast.error("Informe o motivo do desbloqueio.");
    setConfirmOpen(true);
  };

  const unlock = async () => {
    setSaving(true);
    try {
      const response = await qualidadeApi.desbloquear({ motivo: reason.trim(), lotes: selectedRows });
      setConfirmOpen(false);
      setSuccessMessage(response.message);
      setSelected(new Set());
      setReason("");
      await load();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full bg-[#F3F6F9] px-3 py-4 pb-28 sm:px-6 sm:py-5 md:pb-6 lg:px-8">
      <div className="mx-auto max-w-[1180px] space-y-4 sm:space-y-5">
        <PageHeading mode="desbloqueio" />
        <OperationalNotice>Somente caixas atualmente com STATUS 1 aparecem aqui. Ao confirmar, o sistema altera o status para 0 e mantém o registro para permitir rastreabilidade e eventual rebloqueio.</OperationalNotice>
        <Card className="overflow-hidden rounded-2xl border-[#D8E2EC] shadow-[0_8px_24px_rgba(23,61,110,0.07)]">
          <CardHeader className="border-b border-[#E2E9F0] p-4 sm:px-6 sm:pb-4 sm:pt-6"><div className="flex items-center justify-between gap-3"><CardTitle className="text-sm font-black leading-5 text-[#173D6E] sm:text-base">Caixas bloqueadas</CardTitle><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="h-10 shrink-0 rounded-xl px-3 font-bold text-[#173D6E]">{loading ? <Loader2 className="h-4 w-4 animate-spin sm:mr-2" /> : <RefreshCw className="h-4 w-4 sm:mr-2" />} <span className="hidden sm:inline">Atualizar</span></Button></div></CardHeader>
          <CardContent className="space-y-4 p-4 sm:space-y-5 sm:p-6">
            <div className="flex items-center justify-between rounded-xl bg-[#EDF4FA] px-3 py-2.5 md:hidden">
              <label className="flex min-w-0 items-center gap-2.5 text-xs font-black text-[#173D6E]">
                <Checkbox checked={allSelected} onCheckedChange={(checked) => setSelected(checked === true ? new Set(rows.map(loteId)) : new Set())} aria-label="Selecionar todos os bloqueios" />
                Selecionar todos
              </label>
              <span className="text-[11px] font-bold text-[#60758A]">{rows.length} lote(s)</span>
            </div>

            <div className="grid gap-2.5 md:hidden">
              {rows.map((row) => {
                const id = loteId(row);
                const checked = selected.has(id);
                return (
                  <div key={id} role="button" tabIndex={0} onClick={() => setDetail(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setDetail(row); } }} className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition ${checked ? "border-[#1B58A0] bg-[#EDF4FA] shadow-[0_4px_12px_rgba(27,88,160,0.10)]" : row.origem_bloqueio === "MANUAL" ? "border-[#8B73B7] bg-[#F7F3FC]" : "border-[#D6E1EB] bg-white"}`}>
                    <Checkbox checked={checked} onCheckedChange={(value) => toggle(id, value === true)} onClick={(event) => event.stopPropagation()} aria-label={`Selecionar bloqueio de ${formatDateTime(row.data_base_bloqueio)}`} className="h-5 w-5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div><p className="text-[10px] font-black uppercase tracking-wider text-[#60758A]">Data do bloqueio</p><p className="mt-0.5 text-sm font-black text-[#173D6E]">{formatDateTime(row.data_base_bloqueio)}</p></div>
                        <Badge className={`shrink-0 border-0 text-[10px] font-black ${row.origem_bloqueio === "MANUAL" ? "bg-[#E9E0F5] text-[#5B3F86] hover:bg-[#E9E0F5]" : "bg-[#E8F1FB] text-[#194E82] hover:bg-[#E8F1FB]"}`}>{row.origem_bloqueio === "MANUAL" ? "Manual" : row.forma_producao_descricao}</Badge>
                      </div>
                      {row.codigo_barra_interno && <p className="mt-2 truncate rounded-lg bg-white/70 px-2 py-1 font-mono text-xs font-black text-[#5B3F86]">{row.codigo_barra_interno}</p>}
                      <div className="mt-3 flex items-end justify-between border-t border-[#DCE6EF] pt-2.5"><span className="text-[11px] font-semibold text-[#60758A]">Caixas bloqueadas</span><strong className="text-xl font-black text-[#C52233]">{row.caixas_bloqueadas}</strong></div>
                    </div>
                  </div>
                );
              })}
              {!loading && rows.length === 0 && <div className="rounded-2xl border border-dashed border-[#BFCEDD] bg-[#F8FAFC] px-5 py-10 text-center text-sm font-semibold text-[#60758A]">Nenhuma caixa bloqueada no momento.</div>}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-[#D6E1EB] md:block">
              <Table className="min-w-[720px]">
                <TableHeader className="bg-[#173D6E]"><TableRow className="hover:bg-[#173D6E]"><TableHead className="w-12 text-white"><Checkbox checked={allSelected} onCheckedChange={(checked) => setSelected(checked === true ? new Set(rows.map(loteId)) : new Set())} aria-label="Selecionar todos os bloqueios" className="border-white data-[state=checked]:border-white data-[state=checked]:bg-white data-[state=checked]:text-[#173D6E]" /></TableHead><TableHead className="text-[11px] font-black uppercase text-white">Data base do bloqueio</TableHead><TableHead className="text-[11px] font-black uppercase text-white">Produção</TableHead><TableHead className="text-right text-[11px] font-black uppercase text-white">Caixas bloqueadas</TableHead></TableRow></TableHeader>
                <TableBody>
                  {rows.map((row) => { const id = loteId(row); return <TableRow key={id} onClick={() => setDetail(row)} className={`cursor-pointer ${selected.has(id) ? "bg-[#EDF4FA]" : row.origem_bloqueio === "MANUAL" ? "bg-[#F7F3FC] hover:bg-[#EFE8F8]" : undefined}`}><TableCell onClick={(event) => event.stopPropagation()}><Checkbox checked={selected.has(id)} onCheckedChange={(checked) => toggle(id, checked === true)} aria-label={`Selecionar bloqueio de ${formatDateTime(row.data_base_bloqueio)}`} /></TableCell><TableCell className="font-bold text-[#173D6E]">{formatDateTime(row.data_base_bloqueio)}{row.codigo_barra_interno && <span className="mt-1 block font-mono text-[11px] text-[#5B3F86]">{row.codigo_barra_interno}</span>}</TableCell><TableCell className="font-semibold text-[#526A82]">{row.forma_producao_descricao}{row.origem_bloqueio === "MANUAL" && <Badge className="ml-2 border-0 bg-[#E9E0F5] text-[9px] text-[#5B3F86] hover:bg-[#E9E0F5]">Manual</Badge>}</TableCell><TableCell className="text-right font-black text-[#173D6E]">{row.caixas_bloqueadas}</TableCell></TableRow>; })}
                  {!loading && rows.length === 0 && <TableRow><TableCell colSpan={4} className="h-28 text-center font-semibold text-[#60758A]">Nenhuma caixa bloqueada no momento.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
            <div className="space-y-2"><Label htmlFor="unlock-reason" className="text-[10px] font-black uppercase tracking-wider text-[#52708E] sm:text-[11px]">Motivo do desbloqueio (obrigatório)</Label><Textarea id="unlock-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explique a análise e o motivo da liberação." className="min-h-[112px] resize-y rounded-xl border-[#C8D6E4] text-base sm:min-h-[100px] sm:text-sm" maxLength={1000} /></div>
            <div className="hidden gap-3 border-t border-[#E1E8EF] pt-4 md:flex md:items-center md:justify-between"><div className="rounded-lg bg-[#EDF4FA] px-4 py-2 text-sm font-bold text-[#31597D]">{selectedRows.length} bloqueio(s) selecionado(s) · {totalBoxes} caixas</div><Button onClick={requestUnlock} disabled={saving || selectedRows.length === 0} className="bg-[#173D6E] px-8 font-black hover:bg-[#214F83]"><UnlockKeyhole className="mr-2 h-4 w-4" /> Desbloquear</Button></div>
          </CardContent>
        </Card>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#D5E0EA] bg-white/95 p-3 shadow-[0_-8px_24px_rgba(23,61,110,0.12)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0 flex-1"><p className="text-[10px] font-black uppercase tracking-wider text-[#60758A]">Selecionado</p><p className="truncate text-sm font-black text-[#173D6E]">{selectedRows.length} lote(s) · {totalBoxes} caixas</p></div>
          <Button onClick={requestUnlock} disabled={saving || selectedRows.length === 0} className="h-12 shrink-0 rounded-xl bg-[#173D6E] px-5 text-sm font-black hover:bg-[#214F83]"><UnlockKeyhole className="mr-2 h-5 w-5" /> Desbloquear</Button>
        </div>
      </div>
      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black text-[#173D6E]"><ShieldAlert className="h-5 w-5" /> Detalhes do bloqueio</DialogTitle>
            <DialogDescription className="sr-only">Informações registradas para este bloqueio.</DialogDescription>
          </DialogHeader>
          {detail && (
            <div className="space-y-3">
              <div className={`rounded-xl border p-4 ${detail.origem_bloqueio === "MANUAL" ? "border-[#8B73B7] bg-[#F7F3FC]" : "border-[#B9D2E9] bg-[#EDF4FA]"}`}>
                <div className="flex items-center justify-between gap-3"><span className="text-[10px] font-black uppercase tracking-wider text-[#60758A]">Origem</span><Badge className={detail.origem_bloqueio === "MANUAL" ? "border-0 bg-[#5B3F86] text-white hover:bg-[#5B3F86]" : "border-0 bg-[#173D6E] text-white hover:bg-[#173D6E]"}>{detail.origem_bloqueio === "MANUAL" ? "Bloqueio manual" : "Janela de produção"}</Badge></div>
                {detail.codigo_barra_interno && <div className="mt-4"><p className="text-[10px] font-black uppercase tracking-wider text-[#60758A]">Código de barras</p><p className="mt-1 break-all font-mono text-base font-black text-[#5B3F86]">{detail.codigo_barra_interno}</p></div>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[#D6E1EB] p-3"><p className="text-[9px] font-black uppercase tracking-wider text-[#60758A]">Produção</p><p className="mt-1 text-sm font-black text-[#173D6E]">{detail.forma_producao_descricao}</p></div>
                <div className="rounded-xl border border-[#D6E1EB] p-3"><p className="text-[9px] font-black uppercase tracking-wider text-[#60758A]">Caixas</p><p className="mt-1 text-sm font-black text-[#173D6E]">{detail.caixas_bloqueadas}</p></div>
              </div>
              <div className="rounded-xl border border-[#D6E1EB] p-3"><p className="text-[9px] font-black uppercase tracking-wider text-[#60758A]">Data do bloqueio</p><p className="mt-1 text-sm font-bold text-[#173D6E]">{formatDateTime(detail.data_base_bloqueio)}</p></div>
              <div className="rounded-xl border border-[#D6E1EB] p-3"><p className="text-[9px] font-black uppercase tracking-wider text-[#60758A]">Motivo informado</p><p className="mt-1 whitespace-pre-wrap text-sm font-medium leading-5 text-[#405D79]">{detail.motivo_bloqueio || "Motivo não registrado para este bloqueio antigo."}</p></div>
              <div className="rounded-xl border border-[#D6E1EB] p-3"><p className="text-[9px] font-black uppercase tracking-wider text-[#60758A]">Responsável</p><p className="mt-1 text-sm font-bold text-[#173D6E]">{detail.bloqueado_por_nome || "Não registrado"}</p></div>
            </div>
          )}
          <DialogFooter><Button onClick={() => setDetail(null)} className="h-11 w-full bg-[#173D6E] font-black hover:bg-[#214F83] sm:w-auto">Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmOpen} onOpenChange={(open) => !saving && setConfirmOpen(open)}><DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-lg font-black text-[#173D6E] sm:text-xl"><UnlockKeyhole className="h-6 w-6 shrink-0" /> Confirmar desbloqueio?</DialogTitle><DialogDescription className="pt-2 leading-6 text-[#526A82]">Serão desbloqueadas <strong>{totalBoxes} caixas</strong> de {selectedRows.length} lote(s). Os registros serão mantidos com STATUS 0.</DialogDescription></DialogHeader><DialogFooter className="grid gap-2 sm:flex"><Button variant="outline" disabled={saving} onClick={() => setConfirmOpen(false)} className="h-11 font-bold">Cancelar</Button><Button disabled={saving} onClick={() => void unlock()} className="h-11 bg-[#173D6E] font-black hover:bg-[#214F83]">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar desbloqueio</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={Boolean(successMessage)} onOpenChange={(open) => !open && setSuccessMessage(null)}><DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-lg font-black text-[#167451]"><CheckCircle2 className="h-6 w-6 shrink-0" /> Desbloqueio concluído</DialogTitle><DialogDescription className="pt-2 leading-6 text-[#526A82]">{successMessage}</DialogDescription></DialogHeader><DialogFooter><Button onClick={() => setSuccessMessage(null)} className="h-11 w-full bg-[#173D6E] font-bold hover:bg-[#214F83] sm:w-auto">Entendi</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Clock3,
  ListChecks,
  Loader2,
  LockKeyhole,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Tags,
  Trash2,
  UnlockKeyhole,
} from "lucide-react";
import { toast } from "sonner";
import { BarcodeScannerDialog } from "@/components/quality/BarcodeScannerDialog";
import { QualidadeBloqueioDetalhesSheet } from "@/components/quality/QualidadeBloqueioDetalhesSheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  qualidadeApi,
  type QualidadeBloqueioCabecalho,
  type QualidadeBloqueioDetalhe,
  type QualidadeTipoBloqueio,
  type QualidadeValidacaoCaixa,
} from "@/services/qualidade";

const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";
const formatDateTime = (value?: string | null) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "—";
const localParts = (date: Date) => ({ date: date.toISOString().slice(0, 10), time: `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}` });

function Heading({ mode }: { mode: "tipos" | "bloqueio" | "desbloqueio" }) {
  const data = mode === "tipos"
    ? { eyebrow: "QUALIDADE · CONFIGURAÇÃO", title: "Tipos de bloqueio", subtitle: "Padronize os motivos usados pela Qualidade.", icon: Tags }
    : mode === "bloqueio"
      ? { eyebrow: "QUALIDADE · CONTROLE", title: "Bloqueio Qualidade", subtitle: "Impeça a movimentação de caixas até a análise da Qualidade.", icon: LockKeyhole }
      : { eyebrow: "QUALIDADE · LIBERAÇÃO", title: "Desbloqueio Qualidade", subtitle: "Libere operações completas ou somente as caixas conferidas.", icon: UnlockKeyhole };
  const Icon = data.icon;
  return <div className="flex items-start gap-3"><div className="mt-0.5 rounded-2xl bg-[#E9F1F8] p-3 text-[#173D6E]"><Icon className="h-6 w-6" /></div><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#58718A]">{data.eyebrow}</p><h1 className="mt-1 text-2xl font-black tracking-tight text-[#173D6E] sm:text-3xl">{data.title}</h1><p className="mt-1 text-sm font-medium text-[#60758A]">{data.subtitle}</p></div></div>;
}

function ProductionToggle({ value, onChange }: { value: 1 | 3; onChange: (value: 1 | 3) => void }) {
  return <div className="grid grid-cols-2 rounded-xl border border-[#C8D6E4] bg-[#F5F8FB] p-1"><button type="button" onClick={() => onChange(1)} className={`h-10 rounded-lg text-sm font-black ${value === 1 ? "bg-[#173D6E] text-white shadow" : "text-[#526A82]"}`}>Desossa</button><button type="button" onClick={() => onChange(3)} className={`h-10 rounded-lg text-sm font-black ${value === 3 ? "bg-[#173D6E] text-white shadow" : "text-[#526A82]"}`}>Miúdos</button></div>;
}

function TypeSelect({ types, value, onChange }: { types: QualidadeTipoBloqueio[]; value: string; onChange: (value: string) => void }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger className="h-12 rounded-xl border-[#AFC2D4] bg-white font-bold text-[#173D6E]"><SelectValue placeholder="Selecione o tipo" /></SelectTrigger><SelectContent>{types.map((type) => <SelectItem key={type.SEQTIPOBLOQUEIO} value={String(type.SEQTIPOBLOQUEIO)}><span className="font-bold">{type.DESCRICAO}</span>{type.RELACIONADOPRODUCAO === "S" ? " · Produção" : ""}</SelectItem>)}</SelectContent></Select>;
}

export function TiposBloqueioQualidade() {
  const [types, setTypes] = useState<QualidadeTipoBloqueio[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<QualidadeTipoBloqueio | null>(null);
  const [description, setDescription] = useState("");
  const [production, setProduction] = useState(false);
  const [active, setActive] = useState(true);

  const load = async () => { setLoading(true); try { setTypes((await qualidadeApi.listarTipos(true)).tipos); } catch (error) { toast.error(errorMessage(error)); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const reset = () => { setEditing(null); setDescription(""); setProduction(false); setActive(true); };
  const save = async () => {
    if (description.trim().length < 3) return toast.error("Informe uma descrição com pelo menos 3 caracteres.");
    setSaving(true);
    try { await qualidadeApi.salvarTipo({ seq: editing?.SEQTIPOBLOQUEIO, descricao: description.trim(), relacionadoProducao: production, ativo: active }); toast.success(editing ? "Tipo atualizado." : "Tipo criado."); reset(); await load(); } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); }
  };
  const edit = (type: QualidadeTipoBloqueio) => { setEditing(type); setDescription(type.DESCRICAO); setProduction(type.RELACIONADOPRODUCAO === "S"); setActive(type.ATIVO === "S"); };

  return <div className="min-h-full bg-[#F3F6F9] px-3 py-5 sm:px-6 lg:px-8"><div className="mx-auto max-w-[1180px] space-y-5"><Heading mode="tipos" /><div className="grid gap-5 lg:grid-cols-[380px_1fr]"><Card className="h-fit rounded-2xl border-[#D5E0EA] shadow-sm"><CardHeader><CardTitle className="flex items-center gap-2 text-[#173D6E]"><Plus className="h-5 w-5" /> {editing ? "Editar tipo" : "Novo tipo"}</CardTitle></CardHeader><CardContent className="space-y-5"><div className="space-y-2"><Label>Descrição *</Label><Input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={150} placeholder="Ex.: Detector de metais" className="h-12 rounded-xl" /></div><label className="flex items-center justify-between rounded-xl border border-[#D5E0EA] p-4"><div><p className="font-black text-[#173D6E]">Relacionado à produção</p><p className="text-xs text-[#60758A]">Exigirá Desossa ou Miúdos.</p></div><Switch checked={production} onCheckedChange={setProduction} /></label><label className="flex items-center justify-between rounded-xl border border-[#D5E0EA] p-4"><div><p className="font-black text-[#173D6E]">Tipo ativo</p><p className="text-xs text-[#60758A]">Disponível para novos bloqueios.</p></div><Switch checked={active} onCheckedChange={setActive} /></label><div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={reset} className="h-11 font-bold">Limpar</Button><Button onClick={() => void save()} disabled={saving} className="h-11 bg-[#173D6E] font-black hover:bg-[#214F83]">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button></div></CardContent></Card><Card className="overflow-hidden rounded-2xl border-[#D5E0EA] shadow-sm"><CardHeader className="flex-row items-center justify-between"><CardTitle className="text-[#173D6E]">Tipos cadastrados</CardTitle><Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></Button></CardHeader><CardContent className="p-0"><div className="hidden md:block"><Table><TableHeader className="bg-[#173D6E]"><TableRow><TableHead className="text-white">Descrição</TableHead><TableHead className="text-white">Produção</TableHead><TableHead className="text-white">Status</TableHead><TableHead className="text-right text-white">Uso</TableHead><TableHead className="w-20 text-white">Editar</TableHead></TableRow></TableHeader><TableBody>{types.map((type) => <TableRow key={type.SEQTIPOBLOQUEIO}><TableCell className="font-black text-[#173D6E]">{type.DESCRICAO}</TableCell><TableCell>{type.RELACIONADOPRODUCAO === "S" ? "Sim" : "Não"}</TableCell><TableCell><Badge className={type.ATIVO === "S" ? "bg-[#DDEFE8] text-[#12644A] hover:bg-[#DDEFE8]" : "bg-[#E7EBEF] text-[#647587] hover:bg-[#E7EBEF]"}>{type.ATIVO === "S" ? "Ativo" : "Inativo"}</Badge></TableCell><TableCell className="text-right font-bold">{type.TOTAL_UTILIZACOES || 0}</TableCell><TableCell><Button variant="ghost" size="icon" onClick={() => edit(type)}><Pencil className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div><div className="space-y-2 p-4 md:hidden">{types.map((type) => <button key={type.SEQTIPOBLOQUEIO} type="button" onClick={() => edit(type)} className="w-full rounded-xl border border-[#D5E0EA] bg-white p-4 text-left"><div className="flex items-start justify-between"><strong className="text-[#173D6E]">{type.DESCRICAO}</strong><Pencil className="h-4 w-4 text-[#55708A]" /></div><p className="mt-2 text-xs font-semibold text-[#60758A]">{type.RELACIONADOPRODUCAO === "S" ? "Relacionado à produção" : "Bloqueio geral"} · {type.ATIVO === "S" ? "Ativo" : "Inativo"}</p></button>)}</div></CardContent></Card></div></div></div>;
}

type Preview = { total_caixas: number; novas: number; desbloqueadas_antes: number; ja_bloqueadas: number };

export function BloqueioQualidade() {
  const now = useMemo(() => new Date(), []);
  const before = useMemo(() => new Date(now.getTime() - 60 * 60 * 1000), [now]);
  const initial = localParts(before); const final = localParts(now);
  const [types, setTypes] = useState<QualidadeTipoBloqueio[]>([]);
  const [typeId, setTypeId] = useState("");
  const selectedType = types.find((item) => String(item.SEQTIPOBLOQUEIO) === typeId);
  const [mode, setMode] = useState<"P" | "L">("P");
  const [startDate, setStartDate] = useState(initial.date); const [startTime, setStartTime] = useState(initial.time);
  const [endDate, setEndDate] = useState(final.date); const [endTime, setEndTime] = useState(final.time);
  const [production, setProduction] = useState<1 | 3>(1);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [codes, setCodes] = useState<QualidadeValidacaoCaixa[]>([]);
  const [barcode, setBarcode] = useState("");
  const [loading, setLoading] = useState(false); const [saving, setSaving] = useState(false);
  const [scanner, setScanner] = useState(false); const [confirm, setConfirm] = useState(false);
  const [success, setSuccess] = useState<{ message: string; number: number } | null>(null);

  useEffect(() => { qualidadeApi.listarTipos(false).then((result) => { setTypes(result.tipos); if (result.tipos[0]) setTypeId(String(result.tipos[0].SEQTIPOBLOQUEIO)); }).catch((error) => toast.error(errorMessage(error))); }, []);
  const start = `${startDate}T${startTime}:00`; const end = `${endDate}T${endTime}:00`;
  const search = async () => { if (!typeId) return toast.error("Selecione o tipo de bloqueio."); setLoading(true); try { setPreview(await qualidadeApi.buscarPeriodoV2({ seqTipo: Number(typeId), dataInicial: start, dataFinal: end, formaProducao: selectedType?.RELACIONADOPRODUCAO === "S" ? production : null })); } catch (error) { toast.error(errorMessage(error)); setPreview(null); } finally { setLoading(false); } };
  const validateCode = async (raw: string) => {
    const code = raw.replace(/\D/g, "").slice(0, 14); if (!code) return;
    if (codes.some((item) => item.codigo_barra === code)) { toast.info("Este código já está na lista."); return; }
    try { const item = await qualidadeApi.validarCaixaBloqueio(code); if (item.situacao === "NAO_ENCONTRADA") return toast.error(`A caixa ${code} não está disponível no estoque.`); if (item.situacao === "BLOQUEADA") return toast.error(`A caixa ${code} já está no bloqueio nº ${item.seq_bloqueio}.`); setCodes((current) => [...current, item]); setBarcode(""); toast.success(`Caixa ${code} adicionada.`); } catch (error) { toast.error(errorMessage(error)); }
  };
  const scannerComplete = async (readCodes: string[]) => { for (const code of readCodes) await validateCode(code); return true; };
  const requestSave = () => { if (!typeId) return toast.error("Selecione o tipo de bloqueio."); if (reason.trim().length < 3) return toast.error("Informe o motivo do bloqueio."); if (mode === "P" && !preview) return toast.error("Busque as caixas do período antes de bloquear."); if (mode === "L" && !codes.length) return toast.error("Adicione ao menos uma caixa."); const hasReblock = mode === "P" ? Boolean(preview?.desbloqueadas_antes) : codes.some((item) => item.situacao === "DESBLOQUEADA_ANTES"); if (hasReblock) setConfirm(true); else void save(false); };
  const save = async (includeReblocked: boolean) => { setSaving(true); try { const result = await qualidadeApi.criarBloqueioV2({ seqTipo: Number(typeId), origem: mode, motivo: reason.trim(), dataInicial: mode === "P" ? start : null, dataFinal: mode === "P" ? end : null, formaProducao: selectedType?.RELACIONADOPRODUCAO === "S" ? production : null, codigosBarra: mode === "L" ? codes.map((item) => item.codigo_barra) : [], incluirDesbloqueadas: includeReblocked }); setConfirm(false); setSuccess({ message: result.message, number: result.seq_bloqueio }); if (result.erros.length) toast.warning(`${result.erros.length} caixa(s) não puderam ser processadas.`); setCodes([]); setPreview(null); setReason(""); } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); } };

  return <div className="min-h-full bg-[#F3F6F9] px-3 py-5 pb-28 sm:px-6 md:pb-6 lg:px-8"><div className="mx-auto max-w-[1180px] space-y-5"><Heading mode="bloqueio" /><div className="grid grid-cols-2 rounded-2xl border border-[#C8D6E4] bg-white p-1.5 shadow-sm"><button type="button" onClick={() => setMode("P")} className={`h-12 rounded-xl text-sm font-black ${mode === "P" ? "bg-[#173D6E] text-white" : "text-[#526A82]"}`}><Clock3 className="mr-2 inline h-4 w-4" />Por período</button><button type="button" onClick={() => setMode("L")} className={`h-12 rounded-xl text-sm font-black ${mode === "L" ? "bg-[#173D6E] text-white" : "text-[#526A82]"}`}><Barcode className="mr-2 inline h-4 w-4" />Código de barras</button></div><Card className="rounded-2xl border-[#D5E0EA] shadow-sm"><CardContent className="space-y-5 p-4 sm:p-6"><div className="grid gap-4 md:grid-cols-2"><div className="space-y-2"><Label>Tipo de bloqueio *</Label><TypeSelect types={types} value={typeId} onChange={(value) => { setTypeId(value); setPreview(null); }} /></div>{selectedType?.RELACIONADOPRODUCAO === "S" ? <div className="space-y-2"><Label>Produção *</Label><ProductionToggle value={production} onChange={(value) => { setProduction(value); setPreview(null); }} /></div> : <div className="rounded-xl border border-[#B7CADB] bg-[#EAF1F7] p-3 text-sm font-bold text-[#31597D]"><ShieldCheck className="mr-2 inline h-4 w-4" />Este tipo considera todas as formas de produção.</div>}</div>{mode === "P" ? <><div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]"><div className="space-y-2"><Label>Início</Label><div className="grid grid-cols-[1fr_110px] gap-2"><Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPreview(null); }} /><Input type="time" value={startTime} onChange={(e) => { setStartTime(e.target.value); setPreview(null); }} /></div></div><div className="space-y-2"><Label>Fim</Label><div className="grid grid-cols-[1fr_110px] gap-2"><Input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPreview(null); }} /><Input type="time" value={endTime} onChange={(e) => { setEndTime(e.target.value); setPreview(null); }} /></div></div><Button onClick={() => void search()} disabled={loading} className="h-10 self-end bg-[#173D6E] font-black hover:bg-[#214F83] md:h-11">{loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}Buscar caixas</Button></div>{preview && <div className="grid gap-3 sm:grid-cols-4"><Metric label="Encontradas" value={preview.total_caixas} tone="navy" /><Metric label="Novas" value={preview.novas} tone="blue" /><Metric label="Para rebloquear" value={preview.desbloqueadas_antes} tone="amber" /><Metric label="Já bloqueadas" value={preview.ja_bloqueadas} tone="red" /></div>}</> : <><div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]"><Input value={barcode} onChange={(e) => setBarcode(e.target.value.replace(/\D/g, "").slice(0, 14))} onKeyDown={(e) => { if (e.key === "Enter") void validateCode(barcode); }} placeholder="Digite o código e pressione Enter" inputMode="numeric" maxLength={14} className="h-12 rounded-xl text-base font-black" /><Button variant="outline" onClick={() => void validateCode(barcode)} className="h-12 font-black"><Plus className="mr-2 h-4 w-4" />Adicionar</Button><Button onClick={() => setScanner(true)} className="h-12 bg-[#173D6E] font-black hover:bg-[#214F83]"><Camera className="mr-2 h-4 w-4" />Escanear</Button></div><div className="rounded-xl border border-[#D5E0EA] bg-[#F8FAFC] p-3"><div className="mb-2 flex items-center justify-between"><strong className="text-sm text-[#173D6E]">Caixas validadas</strong><Badge>{codes.length}</Badge></div>{codes.length ? <div className="grid gap-2 sm:grid-cols-2">{codes.map((item) => <div key={item.codigo_barra} className="flex items-center justify-between rounded-lg border border-[#C9D7E4] bg-white p-3"><div><p className="font-mono font-black text-[#173D6E]">{item.codigo_barra}</p><p className="text-[11px] font-semibold text-[#60758A]">{item.situacao === "DESBLOQUEADA_ANTES" ? "Será necessário confirmar o rebloqueio" : "Caixa nova"}</p></div><Button variant="ghost" size="icon" onClick={() => setCodes((current) => current.filter((code) => code.codigo_barra !== item.codigo_barra))}><Trash2 className="h-4 w-4 text-[#B42332]" /></Button></div>)}</div> : <p className="py-5 text-center text-sm font-semibold text-[#71869A]">Nenhuma caixa adicionada.</p>}</div></>}<div className="space-y-2"><Label>Motivo detalhado *</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="Descreva a ocorrência e por que as caixas devem permanecer bloqueadas." className="min-h-28 rounded-xl" /></div><div className="hidden justify-end border-t border-[#DDE5EC] pt-4 md:flex"><Button onClick={requestSave} disabled={saving} className="h-11 bg-[#C52233] px-8 font-black hover:bg-[#A91C2B]"><LockKeyhole className="mr-2 h-4 w-4" />Confirmar bloqueio</Button></div></CardContent></Card></div><div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white p-3 md:hidden"><Button onClick={requestSave} disabled={saving} className="h-12 w-full bg-[#C52233] font-black hover:bg-[#A91C2B]"><LockKeyhole className="mr-2 h-5 w-5" />Confirmar bloqueio</Button></div><BarcodeScannerDialog open={scanner} saving={saving} onOpenChange={setScanner} onComplete={scannerComplete} /><Dialog open={confirm} onOpenChange={setConfirm}><DialogContent className="max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-[#9B5B00]"><AlertTriangle />Bloquear novamente?</DialogTitle><DialogDescription>Existem caixas que já foram bloqueadas e liberadas. Deseja incluí-las neste novo bloqueio?</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => void save(false)}>Somente as novas</Button><Button onClick={() => void save(true)} className="bg-[#C52233] hover:bg-[#A91C2B]">Sim, rebloquear</Button></DialogFooter></DialogContent></Dialog><Dialog open={Boolean(success)} onOpenChange={(open) => !open && setSuccess(null)}><DialogContent className="max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-[#12644A]"><CheckCircle2 />Bloqueio concluído</DialogTitle><DialogDescription>{success?.message}</DialogDescription></DialogHeader><div className="rounded-xl bg-[#EAF1F7] p-4 text-center"><p className="text-xs font-black uppercase text-[#60758A]">Número do bloqueio</p><p className="text-3xl font-black text-[#173D6E]">#{success?.number}</p></div><DialogFooter><Button onClick={() => setSuccess(null)} className="bg-[#173D6E]">Entendi</Button></DialogFooter></DialogContent></Dialog></div>;
}

function Metric({ label, value, tone }: { label: string; value: number; tone: "navy" | "blue" | "amber" | "red" }) {
  const colors = { navy: "border-[#95ACC2] bg-[#E6EDF3] text-[#173D6E]", blue: "border-[#8DB9D5] bg-[#E1EEF6] text-[#14547C]", amber: "border-[#D9B675] bg-[#F4EBD9] text-[#815100]", red: "border-[#D9A3A8] bg-[#F4E4E6] text-[#9B2430]" };
  return <div className={`rounded-xl border p-4 ${colors[tone]}`}><p className="text-[10px] font-black uppercase tracking-wider">{label}</p><p className="mt-1 text-2xl font-black">{value}</p></div>;
}

export function DesbloqueioQualidade() {
  const [mode, setMode] = useState<"B" | "L">("B"); const [rows, setRows] = useState<QualidadeBloqueioCabecalho[]>([]); const [selected, setSelected] = useState<Set<number>>(new Set());
  const [codes, setCodes] = useState<QualidadeValidacaoCaixa[]>([]); const [barcode, setBarcode] = useState(""); const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [scanner, setScanner] = useState(false); const [confirm, setConfirm] = useState(false); const [success, setSuccess] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<QualidadeBloqueioDetalhe | null>(null);
  const load = async () => { setLoading(true); try { setRows((await qualidadeApi.listarBloqueiosV2()).bloqueios); setSelected(new Set()); } catch (error) { toast.error(errorMessage(error)); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const openDetail = async (seqBloqueio: number) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      setDetail(await qualidadeApi.detalharBloqueioV2(seqBloqueio));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  };
  const validate = async (raw: string) => { const code = raw.replace(/\D/g, "").slice(0, 14); if (!code) return; if (codes.some((item) => item.codigo_barra === code)) return toast.info("Este código já está na lista."); try { const item = await qualidadeApi.validarCaixaDesbloqueio(code); if (!item.apta) return toast.error(`A caixa ${code} não está bloqueada.`); setCodes((current) => [...current, item]); setBarcode(""); toast.success(`Caixa ${code} pronta para desbloqueio.`); } catch (error) { toast.error(errorMessage(error)); } };
  const scannerComplete = async (items: string[]) => { for (const item of items) await validate(item); return true; };
  const requestSave = () => { if (reason.trim().length < 3) return toast.error("Informe o motivo do desbloqueio."); if (mode === "B" && selected.size === 0) return toast.error("Selecione ao menos um bloqueio."); if (mode === "L" && codes.length === 0) return toast.error("Leia ao menos uma caixa."); setConfirm(true); };
  const save = async () => { setSaving(true); try { const result = await qualidadeApi.desbloquearV2({ motivo: reason.trim(), seqBloqueios: mode === "B" ? Array.from(selected) : [], codigosBarra: mode === "L" ? codes.map((item) => item.codigo_barra) : [] }); setConfirm(false); setSuccess(result.message); if (result.erros.length) toast.warning(`${result.erros.length} caixa(s) não puderam ser liberadas.`); setReason(""); setCodes([]); await load(); } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); } };
  const total = rows.filter((item) => selected.has(item.SEQBLOQUEIO)).reduce((sum, item) => sum + item.CAIXAS_BLOQUEADAS, 0);

  return <div className="min-h-full bg-[#F3F6F9] px-3 py-5 pb-28 sm:px-6 md:pb-6 lg:px-8"><div className="mx-auto max-w-[1180px] space-y-5"><div className="flex items-start justify-between gap-3"><Heading mode="desbloqueio" /><Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /><span className="ml-2 hidden sm:inline">Atualizar</span></Button></div><div className="grid grid-cols-2 rounded-2xl border border-[#C8D6E4] bg-white p-1.5"><button type="button" onClick={() => setMode("B")} className={`h-12 rounded-xl text-sm font-black ${mode === "B" ? "bg-[#173D6E] text-white" : "text-[#526A82]"}`}><ListChecks className="mr-2 inline h-4 w-4" />Por bloqueio</button><button type="button" onClick={() => setMode("L")} className={`h-12 rounded-xl text-sm font-black ${mode === "L" ? "bg-[#173D6E] text-white" : "text-[#526A82]"}`}><Barcode className="mr-2 inline h-4 w-4" />Código de barras</button></div><Card className="rounded-2xl border-[#D5E0EA] shadow-sm"><CardContent className="space-y-5 p-4 sm:p-6">{mode === "B" ? <><div className="flex items-center justify-between"><div><h2 className="font-black text-[#173D6E]">Bloqueios com caixas retidas</h2><p className="text-xs text-[#60758A]">Selecione uma ou mais operações completas.</p></div><Badge className="bg-[#173D6E]">{rows.length}</Badge></div><div className="grid gap-3 md:grid-cols-2">{rows.map((row) => { const checked = selected.has(row.SEQBLOQUEIO); return <button type="button" key={row.SEQBLOQUEIO} onClick={() => { void openDetail(row.SEQBLOQUEIO); setSelected((current) => { const next = new Set(current); if (checked) next.delete(row.SEQBLOQUEIO); else next.add(row.SEQBLOQUEIO); return next; }); }} className={`rounded-2xl border p-4 text-left ${checked ? "border-[#1B58A0] bg-[#E7EFF7] shadow-sm" : "border-[#D5E0EA] bg-white"}`}><div className="flex items-start gap-3"><Checkbox checked={checked} /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><strong className="text-[#173D6E]">Bloqueio #{row.SEQBLOQUEIO}</strong><Badge className="bg-[#DCE8F2] text-[#31597D] hover:bg-[#DCE8F2]">{row.CAIXAS_BLOQUEADAS} caixas</Badge></div><p className="mt-1 truncate text-sm font-bold text-[#3F5F7B]">{row.TIPO_BLOQUEIO}</p><p className="mt-2 text-xs text-[#60758A]">{row.ORIGEM === "P" ? `Período: ${formatDateTime(row.DTAINICIO)} até ${formatDateTime(row.DTAFIM)}` : "Leitura por código de barras"}</p><p className="mt-1 text-xs text-[#60758A]">Responsável: {row.NOMEUSUARIO || "Não informado"}</p><p className="mt-2 text-[11px] font-black text-[#1B58A0]">Clique para conferir as caixas →</p></div></div></button>; })}</div>{!rows.length && !loading && <div className="rounded-xl border border-dashed p-10 text-center font-semibold text-[#60758A]">Nenhuma caixa bloqueada no momento.</div>}</> : <><div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]"><Input value={barcode} onChange={(e) => setBarcode(e.target.value.replace(/\D/g, "").slice(0, 14))} onKeyDown={(e) => { if (e.key === "Enter") void validate(barcode); }} placeholder="Digite o código bloqueado" inputMode="numeric" maxLength={14} className="h-12 rounded-xl font-mono font-black" /><Button variant="outline" onClick={() => void validate(barcode)} className="h-12 font-black"><Plus className="mr-2 h-4 w-4" />Adicionar</Button><Button onClick={() => setScanner(true)} className="h-12 bg-[#173D6E] font-black"><Camera className="mr-2 h-4 w-4" />Escanear</Button></div><div className="grid gap-2 sm:grid-cols-2">{codes.map((item) => <div key={item.codigo_barra} className="flex items-center justify-between rounded-xl border border-[#C9D7E4] bg-white p-3"><div><p className="font-mono font-black text-[#173D6E]">{item.codigo_barra}</p><p className="text-xs text-[#60758A]">Bloqueio #{item.seq_bloqueio} · {item.tipo_bloqueio}</p></div><Button variant="ghost" size="icon" onClick={() => setCodes((current) => current.filter((code) => code.codigo_barra !== item.codigo_barra))}><Trash2 className="h-4 w-4 text-[#B42332]" /></Button></div>)}</div>{!codes.length && <div className="rounded-xl border border-dashed p-10 text-center font-semibold text-[#60758A]">Nenhuma caixa lida.</div>}</>}<div className="space-y-2 border-t border-[#DDE5EC] pt-5"><Label>Motivo do desbloqueio *</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="Registre a análise realizada e o motivo da liberação." className="min-h-28 rounded-xl" /></div><div className="hidden items-center justify-between md:flex"><div className="rounded-xl bg-[#E7EFF7] px-4 py-2 text-sm font-black text-[#31597D]">{mode === "B" ? `${selected.size} bloqueio(s) · ${total} caixas` : `${codes.length} caixa(s)`}</div><Button onClick={requestSave} disabled={saving} className="h-11 bg-[#173D6E] px-8 font-black hover:bg-[#214F83]"><UnlockKeyhole className="mr-2 h-4 w-4" />Desbloquear</Button></div></CardContent></Card></div><div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white p-3 md:hidden"><Button onClick={requestSave} disabled={saving} className="h-12 w-full bg-[#173D6E] font-black"><UnlockKeyhole className="mr-2 h-5 w-5" />Desbloquear</Button></div><BarcodeScannerDialog open={scanner} saving={saving} onOpenChange={setScanner} onComplete={scannerComplete} /><QualidadeBloqueioDetalhesSheet open={detailOpen} onOpenChange={setDetailOpen} loading={detailLoading} detalhe={detail} /><Dialog open={confirm} onOpenChange={setConfirm}><DialogContent className="max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-[#173D6E]"><UnlockKeyhole />Confirmar desbloqueio?</DialogTitle><DialogDescription>{mode === "B" ? `${total} caixas dos bloqueios selecionados serão liberadas.` : `${codes.length} caixas conferidas serão liberadas.`}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setConfirm(false)}>Cancelar</Button><Button onClick={() => void save()} disabled={saving} className="bg-[#173D6E]">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar</Button></DialogFooter></DialogContent></Dialog><Dialog open={Boolean(success)} onOpenChange={(open) => !open && setSuccess(null)}><DialogContent className="max-w-md rounded-2xl"><DialogHeader><DialogTitle className="flex items-center gap-2 text-[#12644A]"><CheckCircle2 />Desbloqueio concluído</DialogTitle><DialogDescription>{success}</DialogDescription></DialogHeader><DialogFooter><Button onClick={() => setSuccess(null)} className="bg-[#173D6E]">Entendi</Button></DialogFooter></DialogContent></Dialog></div>;
}


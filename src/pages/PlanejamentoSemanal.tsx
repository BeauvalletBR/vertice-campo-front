import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Factory, FileDown,
  Loader2, LockKeyhole, PackagePlus, Plus, Save, Search,
  Settings2, Weight,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { WEEK_DAYS, WeeklyPlanningMatrix, planningWeightPerPiece, type PlanningDestination } from "@/components/weekly-planning/WeeklyPlanningMatrix";
import { ContractPlanningView, FinalizePlanningDialog, UnassignedView } from "@/components/weekly-planning/WeeklyPlanningViews";
import { WeeklySlaughterSimulation } from "@/components/weekly-planning/WeeklySlaughterSimulation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { exportWeeklyPlanningPdf } from "@/lib/planejamento-semanal-report";
import {
  type DistributionPayload, type WeekPayload, type WeeklyPlanningConfig,
  type WeeklyPlanningConfiguredProduct, type WeeklyPlanningContract,
  type WeeklyPlanningPanel, type WeeklyPlanningWeek, weeklyPlanningApi,
} from "@/services/weekly-planning";

const kg = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
let rememberedWeeklyPlanningId: number | null = null;
const isoDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const displayDate = (value?: string | null) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
};
const startOfWeek = () => {
  const today = new Date(); const monday = new Date(today); const day = today.getDay();
  monday.setDate(today.getDate() - (day === 0 ? 6 : day - 1)); return monday;
};
const defaultWeek = (): WeekPayload => {
  const start = startOfWeek(); const end = new Date(start); end.setDate(start.getDate() + 6);
  return { nome: `Semana de ${start.toLocaleDateString("pt-BR")}`, data_inicio: isoDate(start), data_fim: isoDate(end), status: "RASCUNHO", observacao: "", simulacao_arroba_media: 0, simulacao_qtd_dias: 0, simulacao_animais_dia: 0 };
};
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";
const weekPayload = (week: WeeklyPlanningWeek, changes: Partial<WeekPayload> = {}): WeekPayload => ({
  nome: week.NOME, data_inicio: String(week.DATA_INICIO).slice(0, 10), data_fim: String(week.DATA_FIM).slice(0, 10),
  nroempresa: week.NROEMPRESA, status: week.STATUS, observacao: week.OBSERVACAO,
  simulacao_arroba_media: Number(week.SIMULACAO_ARROBA_MEDIA || 0), simulacao_qtd_dias: Number(week.SIMULACAO_QTD_DIAS || 0),
  simulacao_animais_dia: Number(week.SIMULACAO_ANIMAIS_DIA || 0), versao: week.VERSAO, ...changes,
});

function Metric({ icon: Icon, label, value, hint }: { icon: typeof Weight; label: string; value: string; hint?: string }) {
  return <Card className="border-[#CFDBE6] bg-white shadow-sm"><CardContent className="flex items-center gap-3 p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF1F7] text-[#174A78]"><Icon className="h-5 w-5" /></span><div className="min-w-0"><p className="text-xs font-black uppercase tracking-wide text-[#6A7F93]">{label}</p><p className="truncate text-xl font-black text-[#173D6E]">{value}</p>{hint && <p className="text-xs text-[#71869A]">{hint}</p>}</div></CardContent></Card>;
}

function WeekDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (payload: WeekPayload) => Promise<void> }) {
  const [form, setForm] = useState<WeekPayload>(defaultWeek); const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setForm(defaultWeek()); }, [open]);
  const save = async () => { setSaving(true); try { await onSave(form); onClose(); } finally { setSaving(false); } };
  return <Dialog open={open} onOpenChange={(next) => !next && onClose()}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle className="text-[#173D6E]">Adicionar semana</DialogTitle><DialogDescription>A produção será lida da Escala para este período. A simulação pode ser preenchida depois.</DialogDescription></DialogHeader><div className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 sm:col-span-2"><span className="text-xs font-black uppercase text-[#526B82]">Nome</span><Input value={form.nome} onChange={(event) => setForm({ ...form, nome: event.target.value })} /></label><label className="space-y-1"><span className="text-xs font-black uppercase text-[#526B82]">Início</span><Input type="date" value={form.data_inicio} onChange={(event) => setForm({ ...form, data_inicio: event.target.value })} /></label><label className="space-y-1"><span className="text-xs font-black uppercase text-[#526B82]">Fim</span><Input type="date" value={form.data_fim} onChange={(event) => setForm({ ...form, data_fim: event.target.value })} /></label><label className="space-y-1 sm:col-span-2"><span className="text-xs font-black uppercase text-[#526B82]">Observação</span><Textarea value={form.observacao || ""} onChange={(event) => setForm({ ...form, observacao: event.target.value })} /></label></div><DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button className="bg-[#174A78]" disabled={saving || !form.nome || !form.data_inicio || !form.data_fim} onClick={() => void save()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Criar semana</Button></DialogFooter></DialogContent></Dialog>;
}

const ALLOCATION_DAYS = [
  { key: "PECAS_SEG", label: "Segunda", weekday: 1 }, { key: "PECAS_TER", label: "Terça", weekday: 2 },
  { key: "PECAS_QUA", label: "Quarta", weekday: 3 }, { key: "PECAS_QUI", label: "Quinta", weekday: 4 },
  { key: "PECAS_SEX", label: "Sexta", weekday: 5 }, { key: "PECAS_SAB", label: "Sábado", weekday: 6 },
  { key: "PECAS_DOM", label: "Domingo", weekday: 0 },
] as const;
type AllocationKey = typeof ALLOCATION_DAYS[number]["key"];
const emptyDistribution = (): DistributionPayload => ({ PECAS_SEG: 0, PECAS_TER: 0, PECAS_QUA: 0, PECAS_QUI: 0, PECAS_SEX: 0, PECAS_SAB: 0, PECAS_DOM: 0 });
const isoWeekday = (value: string) => { const [year, month, day] = value.slice(0, 10).split("-").map(Number); return new Date(year, month - 1, day).getDay(); };

function AddProductDialog({ open, week, contracts, allowed, targetSubgroup, targetDayKey, onClose, onSave }: { open: boolean; week: WeeklyPlanningWeek | null; contracts: WeeklyPlanningContract[]; allowed: Set<number>; targetSubgroup?: string | null; targetDayKey?: AllocationKey | null; onClose: () => void; onSave: (contractId: number, productId: number, weight: number, distribution: DistributionPayload) => Promise<void> }) {
  const filteredContracts = useMemo(() => contracts.map((contract) => ({
    ...contract,
    PRODUTOS: contract.PRODUTOS.filter((product) => allowed.has(product.SEQPRODUTO)
      && (!targetSubgroup || String(product.SUBGRUPO_GER_REND || "").trim().toUpperCase() === targetSubgroup.trim().toUpperCase())),
  })).filter((contract) => contract.PRODUTOS.length), [allowed, contracts, targetSubgroup]);
  const [contractId, setContractId] = useState(""); const [productId, setProductId] = useState(""); const [search, setSearch] = useState(""); const [saving, setSaving] = useState(false); const [weight, setWeight] = useState(0); const [startKey, setStartKey] = useState<AllocationKey>("PECAS_SEG"); const [mode, setMode] = useState<"ATE_PESO" | "DIA_INTEIRO">("ATE_PESO");
  useEffect(() => { if (open) { setContractId(""); setProductId(""); setSearch(""); setWeight(0); setMode("ATE_PESO"); setStartKey(targetDayKey || "PECAS_SEG"); } }, [open, targetDayKey]);
  const choices = filteredContracts.filter((contract) => !search.trim() || `${contract.NROCONTRATO} ${contract.CLIENTE}`.toUpperCase().includes(search.trim().toUpperCase()));
  const contract = filteredContracts.find((item) => item.SEQCONTRATO === Number(contractId)); const product = contract?.PRODUTOS.find((item) => item.SEQPRODUTO === Number(productId));
  const contractGroup = contract?.GRUPOS?.find((group) => String(group.SUBGRUPO_GER_REND || "").trim().toUpperCase() === String(product?.SUBGRUPO_GER_REND || targetSubgroup || "").trim().toUpperCase());
  const contractGroupBalance = Number(contractGroup?.SALDO_A_PLANEJAR ?? contract?.PRODUTOS.reduce((sum, item) => sum + Number(item.SALDO_A_PLANEJAR || 0), 0) ?? 0);
  const selectContract = (value: string) => {
    setContractId(value); setProductId("");
    const selectedContract = filteredContracts.find((item) => item.SEQCONTRATO === Number(value));
    const selectedGroup = selectedContract?.GRUPOS?.find((group) => String(group.SUBGRUPO_GER_REND || "").trim().toUpperCase() === String(targetSubgroup || "").trim().toUpperCase());
    setWeight(Number(selectedGroup?.SALDO_A_PLANEJAR ?? selectedContract?.PRODUTOS.reduce((sum, item) => sum + Number(item.SALDO_A_PLANEJAR || 0), 0) ?? 0));
  };
  const selectProduct = (value: string) => { setProductId(value); setWeight(contractGroupBalance); };
  useEffect(() => { if (product) setWeight(contractGroupBalance); }, [contractGroupBalance, product]);
  const preview = useMemo(() => {
    const distribution = emptyDistribution(); const lines: Array<{ key: AllocationKey; label: string; date: string; pieces: number; weight: number }> = [];
    if (!week || !product || weight <= 0) return { distribution, lines, totalPieces: 0, totalWeight: 0, remaining: weight };
    let remaining = weight; const startIndex = Math.max(0, ALLOCATION_DAYS.findIndex((day) => day.key === startKey));
    for (let index = startIndex; index < ALLOCATION_DAYS.length; index += 1) {
      const definition = ALLOCATION_DAYS[index]; const day = week.DIAS_PRODUCAO.find((item) => isoWeekday(String(item.DATA)) === definition.weekday);
      if (!day || Number(day.ANIMAIS_TOTAL || 0) <= 0) continue;
      const alreadyUsed = week.ITENS.filter((item) => String(item.SUBGRUPO_GER_REND || "").trim().toUpperCase() === String(product.SUBGRUPO_GER_REND || "").trim().toUpperCase()).reduce((sum, item) => sum + Number(item[definition.key] || 0), 0);
      let available = Math.max(0, Math.floor(Number(day.PECAS_DISPONIVEIS || 0) - alreadyUsed));
      if (product.CHINA === "S") {
        const alreadyUsedChina = week.ITENS.filter((item) => {
          const text = String(item.DESCRICAO_PRODUTO || "").toUpperCase();
          return String(item.SUBGRUPO_GER_REND || "").trim().toUpperCase() === String(product.SUBGRUPO_GER_REND || "").trim().toUpperCase()
            && (text.includes("CHINA") || /(^|[^A-Z])CHN([^A-Z]|$)/.test(text));
        }).reduce((sum, item) => sum + Number(item[definition.key] || 0), 0);
        available = Math.min(available, Math.max(0, Math.floor(Number(day.PECAS_CHINA_DISPONIVEIS || 0) - alreadyUsedChina)));
      }
      const weightPerPiece = Number(day.PESO_CARCACA_LIQUIDO_KG || 0) / (Number(day.ANIMAIS_TOTAL) * 2) * (Number(product.RENDIMENTO_PCT || 0) / 100);
      if (available <= 0 || weightPerPiece <= 0) continue;
      const piecesAllowedByContract = Math.floor((remaining + 0.000001) / weightPerPiece);
      const pieces = Math.min(available, piecesAllowedByContract);
      if (pieces <= 0) break;
      const allocatedWeight = pieces * weightPerPiece; distribution[definition.key] = pieces; lines.push({ key: definition.key, label: definition.label, date: String(day.DATA).slice(0, 10), pieces, weight: allocatedWeight }); remaining = Math.max(0, remaining - allocatedWeight);
      if (remaining <= 0.001) break;
    }
    return { distribution, lines, totalPieces: lines.reduce((sum, line) => sum + line.pieces, 0), totalWeight: lines.reduce((sum, line) => sum + line.weight, 0), remaining };
  }, [mode, product, startKey, week, weight]);
  const save = async () => { if (!product || preview.totalPieces <= 0) return; setSaving(true); try { await onSave(Number(contractId), Number(productId), weight, preview.distribution); onClose(); } finally { setSaving(false); } };
  return <Dialog open={open} onOpenChange={(next) => !next && onClose()}><DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle className="text-xl text-[#173D6E]">Direcionar contrato para {week?.NOME}</DialogTitle><DialogDescription>{targetSubgroup ? <>Somente contratos do SUBGRUPO_GER_REND <strong>{targetSubgroup}</strong>. O produto escolhido define apenas o rendimento; o limite é o saldo total desse grupo no contrato.</> : "Selecione o contrato, o produto de referência do rendimento e o dia inicial."}</DialogDescription></DialogHeader><div className="space-y-4"><Input className="h-11 text-base" placeholder="Localizar contrato ou cliente" value={search} onChange={(event) => setSearch(event.target.value)} />{choices.length === 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-900">Nenhum contrato disponível para este SUBGRUPO_GER_REND.</div>}<div className="grid gap-3 md:grid-cols-2"><select className="h-11 w-full rounded-md border border-input bg-white px-3 text-base" value={contractId} onChange={(event) => selectContract(event.target.value)}><option value="">Selecione o contrato...</option>{choices.map((item) => <option key={item.SEQCONTRATO} value={item.SEQCONTRATO}>{item.NROCONTRATO} · {item.CLIENTE}</option>)}</select><select disabled={!contract} className="h-11 w-full rounded-md border border-input bg-white px-3 text-base" value={productId} onChange={(event) => selectProduct(event.target.value)}><option value="">Produto de referência do rendimento...</option>{contract?.PRODUTOS.map((item) => <option key={item.SEQPRODUTO} value={item.SEQPRODUTO}>{item.SEQPRODUTO} · {item.DESCRICAO}{item.CHINA === "S" ? " · CHINA" : ""}</option>)}</select></div>{contract?.SEMANA_PRODUCAO_EXPORTACAO && <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><AlertTriangle className="h-5 w-5 shrink-0" /><div><p className="font-black">Semana informada na planilha de exportação</p><p>Este contrato está marcado na semana <strong>{contract.SEMANA_PRODUCAO_EXPORTACAO}</strong>. Confira se o direcionamento atual está coerente antes de confirmar.</p></div></div>}{product && <><div className="grid gap-3 rounded-lg border border-[#BFD2E2] bg-[#F2F7FA] p-4 md:grid-cols-3"><label className="space-y-1"><span className="text-sm font-black text-[#49667F]">Peso a planejar (kg)</span><Input className="h-11 bg-white text-base font-black" type="number" min="0" max={contractGroupBalance} step="0.001" value={weight} onChange={(event) => setWeight(Math.min(contractGroupBalance, Math.max(0, Number(event.target.value))))} /><button type="button" className="text-xs font-black text-[#174A78]" onClick={() => setWeight(contractGroupBalance)}>Usar saldo total: {kg.format(contractGroupBalance)} kg</button></label><label className="space-y-1"><span className="text-sm font-black text-[#49667F]">Começar em</span><select className="h-11 w-full rounded-md border border-input bg-white px-3 text-base" value={startKey} onChange={(event) => setStartKey(event.target.value as AllocationKey)}>{ALLOCATION_DAYS.map((day) => <option key={day.key} value={day.key}>{day.label}</option>)}</select></label><label className="space-y-1"><span className="text-sm font-black text-[#49667F]">Forma de distribuição</span><select className="h-11 w-full rounded-md border border-input bg-white px-3 text-base" value={mode} onChange={(event) => setMode(event.target.value as "ATE_PESO" | "DIA_INTEIRO")}><option value="ATE_PESO">Até completar o peso informado</option><option value="DIA_INTEIRO">Toda produção disponível, limitada ao peso</option></select></label></div>{product.CHINA === "S" && <div className="rounded-lg border border-[#8DA9C4] bg-[#EAF1F7] p-3 text-sm font-bold text-[#173D6E]">Contrato China: a distribuição está limitada à quantidade China projetada em cada dia.</div>}<div className="rounded-lg border"><div className="grid grid-cols-[1fr_120px_160px] bg-[#E8EFF5] px-3 py-2 text-sm font-black text-[#173D6E]"><span>Dia utilizado</span><span className="text-right">Peças</span><span className="text-right">Peso calculado</span></div>{preview.lines.length ? preview.lines.map((line) => <div key={line.key} className="grid grid-cols-[1fr_120px_160px] border-t px-3 py-2 text-sm"><span className="font-bold">{line.label} · {displayDate(line.date)}</span><span className="text-right font-black">{number.format(line.pieces)}</span><span className="text-right font-black text-[#173D6E]">{kg.format(line.weight)} kg</span></div>) : <p className="p-4 text-center text-sm text-[#667B90]">Não há produção disponível a partir do dia escolhido dentro do limite do contrato.</p>}<div className="flex flex-wrap justify-end gap-5 border-t bg-[#F7FAFC] px-3 py-3 text-sm font-black"><span>{number.format(preview.totalPieces)} peças</span><span>{kg.format(preview.totalWeight)} kg calculados</span>{preview.remaining > 0.01 && <span className="text-orange-700">Restam {kg.format(preview.remaining)} kg sem cobertura nesta semana</span>}</div></div></>}</div><DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button className="bg-[#174A78]" disabled={saving || !product || weight <= 0 || weight > contractGroupBalance || preview.totalPieces <= 0} onClick={() => void save()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PackagePlus className="mr-2 h-4 w-4" />}Adicionar e distribuir</Button></DialogFooter></DialogContent></Dialog>;
}

function ConfigurationView({ config, products, weeks, selectedWeekId, simulationEnabled, reload }: { config: WeeklyPlanningConfig; products: WeeklyPlanningConfiguredProduct[]; weeks: WeeklyPlanningWeek[]; selectedWeekId: number | null; simulationEnabled: boolean; reload: () => Promise<void> }) {
  const [form, setForm] = useState(config); const [selected, setSelected] = useState<Set<number>>(new Set()); const [search, setSearch] = useState(""); const [macro, setMacro] = useState("TODOS"); const [saving, setSaving] = useState(false);
  useEffect(() => setForm(config), [config]); useEffect(() => setSelected(new Set(products.filter((item) => item.SELECIONADO === "S").map((item) => item.SEQPRODUTO))), [products]);
  const groups = useMemo(() => {
    const grouped = new Map<string, { MACRO: string; SUBGRUPO_GER_REND: string; SEQPRODUTOS: number[]; PRODUTOS: string[]; RENDIMENTO_PCT: number }>();
    products.forEach((product) => { const key = `${product.MACRO}|${product.SUBGRUPO_GER_REND}`; const group = grouped.get(key) || { MACRO: product.MACRO, SUBGRUPO_GER_REND: product.SUBGRUPO_GER_REND, SEQPRODUTOS: [], PRODUTOS: [], RENDIMENTO_PCT: 0 }; group.SEQPRODUTOS.push(product.SEQPRODUTO); group.PRODUTOS.push(`${product.SEQPRODUTO} · ${product.PRODUTO}`); group.RENDIMENTO_PCT = Math.max(group.RENDIMENTO_PCT, Number(product.RENDIMENTO_PCT || 0)); grouped.set(key, group); });
    return [...grouped.values()].sort((first, second) => (first.MACRO === "DT DESOS" ? 1 : 2) - (second.MACRO === "DT DESOS" ? 1 : 2) || first.SUBGRUPO_GER_REND.localeCompare(second.SUBGRUPO_GER_REND, "pt-BR"));
  }, [products]);
  const visible = groups.filter((group) => (macro === "TODOS" || group.MACRO === macro) && (!search.trim() || `${group.SUBGRUPO_GER_REND} ${group.PRODUTOS.join(" ")}`.toUpperCase().includes(search.trim().toUpperCase())));
  const selectedGroups = groups.filter((group) => group.SEQPRODUTOS.every((seqproduto) => selected.has(seqproduto))).length;
  const quarters = form.PCT_TRASEIRO + form.PCT_DIANTEIRO + form.PCT_PONTA_AGULHA;
  const setNumber = (key: keyof WeeklyPlanningConfig, value: string) => setForm({ ...form, [key]: Number(value) || 0 });
  const save = async () => { if (Math.abs(quarters - 100) > .2) return toast.warning(`O quarteio totaliza ${number.format(quarters)}%.`); setSaving(true); try { await weeklyPlanningApi.saveConfiguration(form); const result = await weeklyPlanningApi.saveProducts([...selected]); toast.success(result.message); await reload(); } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); } };
  const toggleVisible = (checked: boolean) => setSelected((current) => { const next = new Set(current); visible.forEach((group) => group.SEQPRODUTOS.forEach((seqproduto) => checked ? next.add(seqproduto) : next.delete(seqproduto))); return next; });
  const selectedWeek = weeks.find((item) => item.ID_SEMANA === selectedWeekId) || weeks[0] || null;
  return <div className="space-y-4">{selectedWeek ? <WeeklySlaughterSimulation week={selectedWeek} enabled={simulationEnabled} onSaved={reload} /> : <Card className="border-dashed"><CardContent className="p-8 text-center text-base text-[#667B90]">Cadastre uma semana para configurar a simulação.</CardContent></Card>}<Card className="border-[#C8D6E2] shadow-sm"><CardContent className="p-5"><h2 className="flex items-center gap-2 text-lg font-black text-[#173D6E]"><Settings2 className="h-5 w-5" />Configuração produção</h2><p className="mt-1 text-sm text-[#667B90]">A produção real vem da Escala. Configure aqui as regras fixas e quais cortes participam do planejamento.</p><div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{([["QUEBRA_FRIO_PCT", "Quebra de frio (%)"], ["PCT_CHINA_SEMANA", "China na semana (%)"], ["PCT_TRASEIRO", "Traseiro (%)"], ["PCT_DIANTEIRO", "Dianteiro (%)"], ["PCT_PONTA_AGULHA", "Ponta de agulha (%)"]] as Array<[keyof WeeklyPlanningConfig, string]>).map(([key, label]) => <label key={key} className="space-y-1"><span className="text-sm font-black text-[#526B82]">{label}</span><Input className="h-11 text-base" type="number" min="0" max="100" step="0.01" value={Number(form[key]) || 0} onChange={(event) => setNumber(key, event.target.value)} /></label>)}</div><p className={`mt-3 text-sm font-black ${Math.abs(quarters - 100) <= .2 ? "text-emerald-700" : "text-red-700"}`}>Total do quarteio: {number.format(quarters)}%</p><p className="mt-1 text-xs font-semibold text-[#60778D]">O percentual China é o padrão usado nos animais simulados; a escala real continua usando a quantidade China informada por dia.</p></CardContent></Card>
    <Card className="border-[#C8D6E2] shadow-sm"><CardContent className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-[#173D6E]">SUBGRUPO_GER_REND participantes</h3><p className="text-sm text-[#667B90]">A seleção é feita pelo subgrupo. Todos os códigos de produto pertencentes a ele são incluídos automaticamente.</p></div><span className="rounded-full bg-[#EAF1F7] px-3 py-1 text-sm font-black text-[#174A78]">{selectedGroups} subgrupos selecionados</span></div><div className="mt-4 flex flex-wrap gap-2"><label className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-[#6D8296]" /><Input className="h-11 pl-9 text-base" placeholder="Pesquisar SUBGRUPO_GER_REND" value={search} onChange={(event) => setSearch(event.target.value)} /></label>{[{ value: "TODOS", label: "Todos" }, { value: "DT DESOS", label: "1. Dianteiro" }, { value: "TR DESOS", label: "2. Traseiro" }].map((item) => <Button key={item.value} variant={macro === item.value ? "default" : "outline"} className={macro === item.value ? "bg-[#174A78]" : ""} onClick={() => setMacro(item.value)}>{item.label}</Button>)}<Button variant="outline" onClick={() => toggleVisible(true)}>Marcar visíveis</Button><Button variant="outline" onClick={() => toggleVisible(false)}>Desmarcar visíveis</Button></div><div className="mt-3 max-h-[48vh] overflow-auto rounded-lg border"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-[#E8EFF5] text-[#173D6E]"><tr><th className="w-12 p-3"></th><th className="p-3">Grupo</th><th className="p-3">SUBGRUPO_GER_REND</th><th className="p-3 text-center">Produtos vinculados</th><th className="p-3 text-right">Rendimento</th></tr></thead><tbody>{visible.map((group) => { const checked = group.SEQPRODUTOS.every((seqproduto) => selected.has(seqproduto)); return <tr key={`${group.MACRO}-${group.SUBGRUPO_GER_REND}`} className="border-t hover:bg-[#F5F8FA]"><td className="p-3 text-center"><input className="h-4 w-4" type="checkbox" checked={checked} onChange={(event) => setSelected((current) => { const next = new Set(current); group.SEQPRODUTOS.forEach((seqproduto) => event.target.checked ? next.add(seqproduto) : next.delete(seqproduto)); return next; })} /></td><td className="p-3 font-bold">{group.MACRO === "DT DESOS" ? "Dianteiro" : "Traseiro"}</td><td className="p-3 text-base font-black text-[#173D6E]">{group.SUBGRUPO_GER_REND}</td><td className="p-3 text-center"><span className="rounded-full bg-[#EAF1F7] px-2 py-1 font-black text-[#174A78]">{group.SEQPRODUTOS.length}</span></td><td className="p-3 text-right">{number.format(group.RENDIMENTO_PCT)}%</td></tr>; })}</tbody></table></div><div className="mt-4 flex justify-end"><Button className="bg-[#174A78] text-base" disabled={saving} onClick={() => void save()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Salvar configuração produção</Button></div></CardContent></Card></div>;
}

export default function PlanejamentoSemanal() {
  const location = useLocation(); const navigate = useNavigate();
  const view = location.pathname.endsWith("/configuracao") ? "CONFIGURACAO" : location.pathname.endsWith("/por-contrato") ? "CONTRATO" : location.pathname.endsWith("/sem-destino") ? "SEM_DESTINO" : "PLANEJAMENTO";
  const [data, setData] = useState<WeeklyPlanningPanel | null>(() => weeklyPlanningApi.getCachedPanel()); const [loading, setLoading] = useState(() => !weeklyPlanningApi.getCachedPanel()); const [selectedId, setSelectedId] = useState<number | null>(() => { const cached = weeklyPlanningApi.getCachedPanel(); return rememberedWeeklyPlanningId && cached?.semanas.some((item) => item.ID_SEMANA === rememberedWeeklyPlanningId) ? rememberedWeeklyPlanningId : cached?.semanas[0]?.ID_SEMANA || null; }); const [weekDialog, setWeekDialog] = useState(false); const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const reload = async (forceNetwork = false) => { const panel = await weeklyPlanningApi.getPanel(forceNetwork); setData(panel); setSelectedId((current) => current && panel.semanas.some((item) => item.ID_SEMANA === current) ? current : panel.semanas[0]?.ID_SEMANA || null); };
  useEffect(() => { if (!weeklyPlanningApi.getCachedPanel()) { setLoading(true); reload().catch((error) => toast.error(errorMessage(error))).finally(() => setLoading(false)); } }, []);
  useEffect(() => { rememberedWeeklyPlanningId = selectedId; }, [selectedId]);
  const selected = data?.semanas.find((item) => item.ID_SEMANA === selectedId) || null; const index = data?.semanas.findIndex((item) => item.ID_SEMANA === selectedId) ?? -1;
  const totalAnimals = selected?.DIAS_PRODUCAO.reduce((sum, day) => sum + Number(day.ANIMAIS_TOTAL || 0), 0) || 0; const locked = selected?.STATUS === "FECHADO" || selected?.STATUS === "CANCELADO";
  const allowed = useMemo(() => new Set(data?.produtos_configuracao.filter((item) => item.SELECIONADO === "S").map((item) => item.SEQPRODUTO) || []), [data?.produtos_configuracao]);
  const createWeek = async (payload: WeekPayload) => { try { const result = await weeklyPlanningApi.createWeek(payload); toast.success(result.message); await reload(); setSelectedId(result.id_semana); } catch (error) { toast.error(errorMessage(error)); throw error; } };
  const updateWeek = async (payload: WeekPayload) => { if (!selected) return; try { const result = await weeklyPlanningApi.updateWeek(selected.ID_SEMANA, payload); toast.success(result.message); await reload(); } catch (error) { toast.error(errorMessage(error)); throw error; } };
  const addDirection = async (destination: PlanningDestination, contractId: number | null, productId: number | null, weight: number, distribution: DistributionPayload, subgroup: string) => { if (!selected) return; try { const result = await weeklyPlanningApi.addItem(selected.ID_SEMANA, contractId, productId, weight, distribution, destination, subgroup); toast.success(result.message); await reload(); } catch (error) { toast.error(errorMessage(error)); throw error; } };
  const updateDirection = async (item: WeeklyPlanningWeek["ITENS"][number], distribution: DistributionPayload) => { try { const result = await weeklyPlanningApi.updateItem(item.ID_ITEM, distribution); toast.success(result.message); await reload(); } catch (error) { toast.error(errorMessage(error)); throw error; } };
  const deleteItem = async (id: number, deleteOperation = false) => { try { const result = await weeklyPlanningApi.deleteItem(id, deleteOperation); toast.success(result.message); await reload(); } catch (error) { toast.error(errorMessage(error)); } };
  if (loading) return <div className="flex min-h-[60vh] items-center justify-center bg-[#F4F7FA]"><Loader2 className="h-8 w-8 animate-spin text-[#174A78]" /></div>;
  if (!data) return <div className="p-8 text-center font-bold text-red-700">Não foi possível abrir o Planejamento semanal.</div>;

  const dayMap = selected ? Object.fromEntries(WEEK_DAYS.map(({ key, weekday }) => [key, selected.DIAS_PRODUCAO.find((day) => { const [year, month, date] = String(day.DATA).slice(0, 10).split("-").map(Number); return new Date(year, month - 1, date).getDay() === weekday; })])) : {};
  const availability = selected ? data.subgrupos.reduce((sum, subgroup) => sum + WEEK_DAYS.reduce((daySum, { key }) => daySum + Number((dayMap as Record<string, { PECAS_DISPONIVEIS?: number }>)[key]?.PECAS_DISPONIVEIS || 0), 0), 0) : 0;
  const directed = selected ? data.subgrupos.reduce((sum, subgroup) => sum + WEEK_DAYS.reduce((daySum, { key }) => { const available = Number((dayMap as Record<string, { PECAS_DISPONIVEIS?: number }>)[key]?.PECAS_DISPONIVEIS || 0); const used = selected.ITENS.filter((item) => String(item.SUBGRUPO_GER_REND).trim().toUpperCase() === String(subgroup.SUBGRUPO_GER_REND).trim().toUpperCase()).reduce((itemSum, item) => itemSum + Number(item[key] || 0), 0); return daySum + Math.min(available, used); }, 0), 0) : 0;
  const unassignedWeight = selected ? data.subgrupos.reduce((sum, subgroup) => sum + WEEK_DAYS.reduce((daySum, { key }) => { const day = (dayMap as Record<string, WeeklyPlanningWeek["DIAS_PRODUCAO"][number]>)[key]; const available = Number(day?.PECAS_DISPONIVEIS || 0); const used = selected.ITENS.filter((item) => String(item.SUBGRUPO_GER_REND).trim().toUpperCase() === String(subgroup.SUBGRUPO_GER_REND).trim().toUpperCase()).reduce((itemSum, item) => itemSum + Number(item[key] || 0), 0); return daySum + Math.max(0, available - used) * planningWeightPerPiece(day, Number(subgroup.RENDIMENTO_REFERENCIA_PCT || 0), subgroup.MACRO); }, 0), 0) : 0;
  const exportPlanningPdf = async () => {
    if (!selected || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportWeeklyPlanningPdf({
        week: selected,
        subgroups: data.subgrupos,
        totalAnimals,
        directedPercent: availability > 0 ? directed / availability * 100 : 0,
        unassignedWeight,
      });
      toast.success("PDF completo do planejamento gerado com sucesso.");
    } catch (error) {
      console.error("Falha ao gerar o PDF do planejamento semanal:", error);
      toast.error("Não foi possível gerar o PDF do planejamento.");
    } finally {
      setExportingPdf(false);
    }
  };

  return <div className="min-h-full bg-[#F4F7FA] p-3 sm:p-4"><div className="mx-auto max-w-[1900px] space-y-3"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-black text-[#102F53]">Planejamento semanal</h1><p className="text-xs font-semibold text-[#667B90]">Planeje a produção da desossa e direcione os cortes sem alterar estoque físico.</p></div><div className="flex flex-wrap items-center gap-2">{selected && <><Button variant="outline" size="icon" disabled={index >= data.semanas.length - 1} onClick={() => setSelectedId(data.semanas[index + 1]?.ID_SEMANA || selectedId)}><ChevronLeft className="h-4 w-4" /></Button><select className="h-10 min-w-[240px] rounded-md border border-[#BFCFDC] bg-white px-3 text-sm font-black text-[#173D6E]" value={selected.ID_SEMANA} onChange={(event) => setSelectedId(Number(event.target.value))}>{data.semanas.map((week) => <option key={week.ID_SEMANA} value={week.ID_SEMANA}>{displayDate(week.DATA_INICIO)} a {displayDate(week.DATA_FIM)}</option>)}</select><Button variant="outline" size="icon" disabled={index <= 0} onClick={() => setSelectedId(data.semanas[index - 1]?.ID_SEMANA || selectedId)}><ChevronRight className="h-4 w-4" /></Button></>}<Button variant="outline" onClick={() => setWeekDialog(true)}><Plus className="mr-1.5 h-4 w-4" />Nova semana</Button>{selected && <span className="rounded-full bg-[#E5EBF0] px-3 py-1.5 text-[10px] font-black uppercase text-[#526B82]">{selected.STATUS.replace("_", " ")}</span>}<Button variant="outline" disabled={!selected || exportingPdf} onClick={() => void exportPlanningPdf()}>{exportingPdf ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}{exportingPdf ? "Gerando..." : "Exportar PDF"}</Button><Button variant="outline" disabled={!selected || locked} onClick={() => selected && void updateWeek(weekPayload(selected, { status: "EM_PLANEJAMENTO" }))}><Save className="mr-2 h-4 w-4" />Salvar</Button><Button disabled={!selected || locked} onClick={() => setFinalizeOpen(true)} className="bg-[#B5122B] hover:bg-[#951025]"><CheckCircle2 className="mr-2 h-4 w-4" />Finalizar</Button></div></header>
    <div className="flex overflow-x-auto rounded-xl border border-[#D2DDE6] bg-white px-2">{[{ key: "PLANEJAMENTO", label: "Planejamento", path: "/planejamento-semanal" }, { key: "CONTRATO", label: "Por contrato", path: "/planejamento-semanal/por-contrato" }, { key: "SEM_DESTINO", label: "Sem destino", path: "/planejamento-semanal/sem-destino" }, { key: "CONFIGURACAO", label: "Configuração de produção", path: "/planejamento-semanal/configuracao" }].map((tab) => <button key={tab.key} onClick={() => navigate(tab.path)} className={`whitespace-nowrap border-b-2 px-5 py-3 text-sm font-black ${view === tab.key ? "border-[#B5122B] text-[#B5122B]" : "border-transparent text-[#526B82]"}`}>{tab.label}</button>)}</div>
    {!data.estrutura_configurada && <div className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><AlertTriangle className="h-5 w-5" /><div><p className="font-black">Estrutura do banco precisa ser atualizada</p><p className="text-sm">Execute novamente <code>sql/criar_planejamento_semanal.sql</code>.</p></div></div>}
    {view === "CONFIGURACAO" ? <ConfigurationView config={data.configuracao_desossa} products={data.produtos_configuracao} weeks={data.semanas} selectedWeekId={selectedId} simulationEnabled={Boolean(data.simulacao_diaria_configurada)} reload={reload} /> : !selected ? <Card className="border-dashed"><CardContent className="p-12 text-center text-[#71869A]">Adicione a primeira semana.</CardContent></Card> : view === "CONTRATO" ? <ContractPlanningView week={selected} contracts={data.contratos} onUpdate={updateDirection} onGoPlanning={() => navigate("/planejamento-semanal")} /> : view === "SEM_DESTINO" ? <UnassignedView week={selected} subgroups={data.subgrupos} onGoPlanning={() => navigate("/planejamento-semanal")} /> : <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-3"><Metric icon={Factory} label="Animais previstos" value={number.format(totalAnimals)} /><Metric icon={PackagePlus} label="Produção direcionada" value={`${number.format(availability > 0 ? directed / availability * 100 : 0)}%`} /><Metric icon={Weight} label="Peso sem destino" value={`${kg.format(unassignedWeight)} kg`} /></div>{locked && <div className="flex items-center gap-2 rounded-lg border bg-[#EEF3F7] p-3 text-sm font-bold text-[#45637D]"><LockKeyhole className="h-4 w-4" />Esta semana está bloqueada.</div>}<WeeklyPlanningMatrix week={selected} subgroups={data.subgrupos} contracts={data.contratos} products={data.produtos_configuracao} destinationsConfigured={Boolean(data.destinos_configurados)} automaticConfigured={Boolean(data.planejamento_automatico_configurado)} locked={Boolean(locked)} onAdd={addDirection} onAutomaticConfirmed={reload} onUpdate={updateDirection} onDelete={deleteItem} /></div>}
    <WeekDialog open={weekDialog} onClose={() => setWeekDialog(false)} onSave={createWeek} />{selected && <FinalizePlanningDialog open={finalizeOpen} onClose={() => setFinalizeOpen(false)} week={selected} subgroups={data.subgrupos} onFinalize={async () => { await updateWeek(weekPayload(selected, { status: "FECHADO" })); setFinalizeOpen(false); }} />}
  </div></div>;
}

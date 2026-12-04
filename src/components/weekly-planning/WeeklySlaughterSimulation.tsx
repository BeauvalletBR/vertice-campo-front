import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Beef, CalendarDays, CheckCircle2, Layers3, Loader2, Pencil, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { type DailySimulationPayload, type SimulationMode, type WeeklyPlanningDay, type WeeklyPlanningWeek, weeklyPlanningApi } from "@/services/weekly-planning";
import { calculateSimulationPreview, draftFromDay, simulationSnapshot, type SimulationDraft } from "./weekly-planning-simulation";

const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const dayName = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
const longDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
const weekday = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).getDay();

const buildDrafts = (week: WeeklyPlanningWeek) => Object.fromEntries(
  week.DIAS_PRODUCAO.map((day) => [String(day.DATA).slice(0, 10), draftFromDay(day)]),
) as Record<string, SimulationDraft | null>;

function Summary({ icon: Icon, label, value, tone = "blue" }: { icon: typeof Beef; label: string; value: string; tone?: "blue" | "amber" | "green" }) {
  const colors = tone === "amber" ? "bg-amber-50 text-amber-700" : tone === "green" ? "bg-emerald-50 text-emerald-700" : "bg-[#EAF1F7] text-[#174A78]";
  return <div className="flex min-w-0 items-center gap-3 rounded-lg border border-[#D3DEE7] bg-white px-4 py-3"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${colors}`}><Icon className="h-5 w-5" /></span><div className="min-w-0"><p className="min-h-6 text-[10px] font-black uppercase leading-tight tracking-wide text-[#667B90]">{label}</p><p className="text-xl font-black text-[#173D6E]">{value}</p></div></div>;
}

function ModeSelector({ value, onChange }: { value: SimulationMode; onChange: (mode: SimulationMode) => void }) {
  return <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => onChange("COMPLETAR")} className={`rounded-lg border p-3 text-left text-sm font-black ${value === "COMPLETAR" ? "border-[#174A78] bg-[#EAF1F7] text-[#173D6E]" : "border-[#D4DEE7] bg-white text-[#60778D]"}`}>Completar até uma quantidade</button><button type="button" onClick={() => onChange("ADICIONAR")} className={`rounded-lg border p-3 text-left text-sm font-black ${value === "ADICIONAR" ? "border-[#174A78] bg-[#EAF1F7] text-[#173D6E]" : "border-[#D4DEE7] bg-white text-[#60778D]"}`}>Adicionar animais</button></div>;
}

function SimulationFields({ draft, day, onChange }: { draft: SimulationDraft; day: WeeklyPlanningDay; onChange: (draft: SimulationDraft) => void }) {
  const preview = calculateSimulationPreview(day, draft);
  return <div className="space-y-4"><ModeSelector value={draft.mode} onChange={(mode) => onChange({ ...draft, mode })} /><div className="grid gap-3 sm:grid-cols-3"><label className="space-y-1"><span className="text-xs font-black uppercase text-[#526B82]">{draft.mode === "COMPLETAR" ? "Total desejado de animais" : "Animais adicionais"}</span><Input type="number" min="0" step="1" value={draft.quantity} onChange={(event) => onChange({ ...draft, quantity: Number(event.target.value) })} /></label><label className="space-y-1"><span className="text-xs font-black uppercase text-[#526B82]">Arroba média dos adicionais</span><Input type="number" min="0" step="0.01" value={draft.averageArroba} onChange={(event) => onChange({ ...draft, averageArroba: Number(event.target.value) })} /></label><label className="space-y-1"><span className="text-xs font-black uppercase text-[#526B82]">China nos adicionais (%)</span><Input type="number" min="0" max="100" step="0.1" value={draft.chinaPercent} onChange={(event) => onChange({ ...draft, chinaPercent: Number(event.target.value) })} /></label></div><div className="grid grid-cols-4 gap-2 rounded-xl border border-[#D5E0E9] bg-[#F6F9FB] p-3"><Preview label="Animais adicionais" value={`+${quantity.format(preview.simulatedAnimals)}`} /><Preview label="China adicional" value={quantity.format(preview.simulatedAnimals * draft.chinaPercent / 100)} /><Preview label="Total previsto" value={quantity.format(preview.totalAnimals)} /><Preview label="Média final" value={`${decimal.format(preview.weightedAverageArroba)} @`} /></div>{draft.mode === "COMPLETAR" && draft.quantity <= Number(day.ANIMAIS_ESCALA || 0) && <p className="text-xs font-bold text-amber-800">A Escala já atingiu essa meta. O complemento calculado será zero e nenhum animal real será reduzido.</p>}{draft.mode === "ADICIONAR" && draft.quantity > 0 && <p className="text-xs font-semibold text-[#60778D]">Este complemento fica fixo mesmo quando a Escala mudar, até ser revisado ou removido.</p>}</div>;
}

function Preview({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><p className="text-[9px] font-black uppercase leading-tight text-[#71869A]">{label}</p><p className="mt-1 truncate text-base font-black text-[#173D6E]">{value}</p></div>;
}

export function WeeklySlaughterSimulation({ week, enabled, onSaved }: { week: WeeklyPlanningWeek; enabled: boolean; onSaved: () => Promise<void> }) {
  const days = useMemo(() => [...week.DIAS_PRODUCAO].sort((first, second) => String(first.DATA).localeCompare(String(second.DATA))), [week.DIAS_PRODUCAO]);
  const [drafts, setDrafts] = useState<Record<string, SimulationDraft | null>>(() => buildDrafts(week));
  const [savedSnapshot, setSavedSnapshot] = useState(() => simulationSnapshot(buildDrafts(week)));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<SimulationDraft>({ mode: "COMPLETAR", quantity: 0, averageArroba: 0, chinaPercent: 0 });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkDraft, setBulkDraft] = useState<SimulationDraft>({ mode: "COMPLETAR", quantity: 0, averageArroba: 0, chinaPercent: 0 });
  const [clearOpen, setClearOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const next = buildDrafts(week);
    setDrafts(next);
    setSavedSnapshot(simulationSnapshot(next));
    setSelectedDate(null);
  }, [week]);

  const selectedDay = days.find((day) => String(day.DATA).slice(0, 10) === selectedDate) || null;
  const openDay = (day: WeeklyPlanningDay) => {
    const key = String(day.DATA).slice(0, 10);
    const existing = drafts[key];
    setEditDraft(existing || {
      mode: "COMPLETAR",
      quantity: Math.max(0, Math.trunc(Number(day.ANIMAIS_ESCALA || 0))),
      averageArroba: Number(day.ARROBA_MEDIA_ESCALA || week.ARROBA_MEDIA || 0),
      chinaPercent: Number(week.PCT_CHINA_SEMANA ?? day.PCT_CHINA_TOTAL ?? 0),
    });
    setSelectedDate(key);
  };
  const totals = days.reduce((result, day) => {
    const key = String(day.DATA).slice(0, 10);
    const preview = calculateSimulationPreview(day, drafts[key]);
    return { scale: result.scale + Number(day.ANIMAIS_ESCALA || 0), simulated: result.simulated + preview.simulatedAnimals, total: result.total + preview.totalAnimals };
  }, { scale: 0, simulated: 0, total: 0 });
  const dirty = simulationSnapshot(drafts) !== savedSnapshot;

  const validate = (day: WeeklyPlanningDay, draft: SimulationDraft) => {
    if (!Number.isInteger(draft.quantity) || draft.quantity < 0) return "A quantidade de animais deve ser inteira e não negativa.";
    const preview = calculateSimulationPreview(day, draft);
    if (draft.quantity > 0 && draft.averageArroba <= 0) return "Informe uma arroba média maior que zero.";
    if (draft.chinaPercent < 0 || draft.chinaPercent > 100) return "O percentual China deve ficar entre 0% e 100%.";
    return null;
  };
  const applyDay = () => {
    if (!selectedDay || !selectedDate) return;
    const error = validate(selectedDay, editDraft);
    if (error) return toast.warning(error);
    setDrafts((current) => ({ ...current, [selectedDate]: editDraft.quantity > 0 ? editDraft : null }));
    setSelectedDate(null);
  };
  const removeDay = () => {
    if (!selectedDate) return;
    setDrafts((current) => ({ ...current, [selectedDate]: null }));
    setSelectedDate(null);
  };
  const openBulk = () => {
    setBulkSelected(new Set(days.filter((day) => { const value = weekday(String(day.DATA)); return value >= 1 && value <= 5; }).map((day) => String(day.DATA).slice(0, 10))));
    setBulkDraft({ mode: "COMPLETAR", quantity: 0, averageArroba: Number(week.ARROBA_MEDIA || days.find((day) => Number(day.ARROBA_MEDIA_ESCALA) > 0)?.ARROBA_MEDIA_ESCALA || 0), chinaPercent: Number(week.PCT_CHINA_SEMANA ?? days.find((day) => Number(day.PCT_CHINA_TOTAL) > 0)?.PCT_CHINA_TOTAL ?? 0) });
    setBulkOpen(true);
  };
  const bulkPreview = days.filter((day) => bulkSelected.has(String(day.DATA).slice(0, 10))).map((day) => ({ day, preview: calculateSimulationPreview(day, bulkDraft) }));
  const applyBulk = () => {
    for (const item of bulkPreview) {
      const error = validate(item.day, bulkDraft);
      if (error) return toast.warning(`${dayName(String(item.day.DATA))}: ${error}`);
    }
    setDrafts((current) => {
      const next = { ...current };
      bulkPreview.forEach(({ day }) => { next[String(day.DATA).slice(0, 10)] = bulkDraft.quantity > 0 ? { ...bulkDraft } : null; });
      return next;
    });
    setBulkOpen(false);
  };
  const save = async () => {
    if (!enabled) return toast.warning("Atualize a estrutura do banco antes de salvar.");
    const simulations: DailySimulationPayload[] = [];
    for (const day of days) {
      const key = String(day.DATA).slice(0, 10); const draft = drafts[key];
      if (!draft || draft.quantity <= 0) continue;
      const error = validate(day, draft);
      if (error) return toast.warning(`${dayName(key)}: ${error}`);
      simulations.push({ data_abate: key, modo: draft.mode, quantidade: draft.quantity, arroba_media: draft.averageArroba, percentual_china: draft.chinaPercent });
    }
    setSaving(true);
    try {
      const result = await weeklyPlanningApi.saveSimulations(week.ID_SEMANA, simulations);
      toast.success(result.message);
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a simulação.");
    } finally { setSaving(false); }
  };

  return <Card className="border-[#C8D6E2] shadow-sm"><CardContent className="p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 text-xl font-black text-[#173D6E]"><Beef className="h-5 w-5" />Simulação semanal de abate</h2><p className="text-sm text-[#667B90]">Complete a Escala por data sem alterar os animais originais.</p></div>{dirty && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800">Alterações ainda não salvas</span>}</div>
    {!enabled && <div className="mt-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950"><AlertTriangle className="h-5 w-5 shrink-0" /><span>Execute <code>sql/migrar_planejamento_semanal_simulacao_diaria.sql</code>. As simulações antigas continuam sendo exibidas até a migração.</span></div>}
    <div className="mt-3 grid gap-2 sm:grid-cols-3"><Summary icon={Beef} label="Animais da Escala" value={quantity.format(totals.scale)} /><Summary icon={Layers3} label="Animais adicionais simulados" value={quantity.format(totals.simulated)} tone="amber" /><Summary icon={CheckCircle2} label="Total previsto da semana" value={quantity.format(totals.total)} tone="green" /></div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">{days.map((day) => { const key = String(day.DATA).slice(0, 10); const draft = drafts[key]; const preview = calculateSimulationPreview(day, draft); const scale = Number(day.ANIMAIS_ESCALA || 0); const fullSimulation = scale === 0 && preview.simulatedAnimals > 0; const tone = preview.simulatedAnimals > 0 ? "border-amber-300 bg-amber-50/50" : scale > 0 ? "border-sky-200 bg-sky-50/50" : "border-slate-200 bg-slate-50"; return <button type="button" disabled={week.STATUS === "FECHADO" || week.STATUS === "CANCELADO"} key={key} onClick={() => openDay(day)} className={`min-h-[168px] rounded-lg border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-70 ${tone}`}><div className="flex items-center justify-between"><p className="text-xs font-black uppercase text-[#173D6E]">{dayName(key)}</p><Pencil className="h-3.5 w-3.5 text-[#60778D]" /></div><p className="mt-2 text-lg font-black text-[#173D6E]">{quantity.format(preview.totalAnimals)} animais</p><p className="mt-1 text-xs font-bold text-sky-800">Escala: {quantity.format(scale)}</p><p className={`text-xs font-bold ${preview.simulatedAnimals > 0 ? "text-amber-800" : "text-[#7A8DA0]"}`}>Simulado: +{quantity.format(preview.simulatedAnimals)}</p><div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-[#173D6E] px-2 py-1 text-white"><span className="text-[9px] font-black uppercase tracking-wide">China</span><span className="whitespace-nowrap text-[11px] font-black">{quantity.format(Number(day.ANIMAIS_CHINA_TOTAL || 0))} · {decimal.format(Number(day.PCT_CHINA_TOTAL || 0))}%</span></div><p className="mt-1 text-xs font-black text-[#526B82]">Média final: {preview.totalAnimals > 0 ? `${decimal.format(preview.weightedAverageArroba)} @` : "—"}</p>{fullSimulation && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-800">Totalmente simulado</span>}</button>; })}</div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6E1E9] pt-3"><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={week.STATUS === "FECHADO" || week.STATUS === "CANCELADO"} onClick={openBulk}><CalendarDays className="mr-2 h-4 w-4" />Simular vários dias</Button><Button variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800" disabled={week.STATUS === "FECHADO" || week.STATUS === "CANCELADO" || !Object.values(drafts).some(Boolean)} onClick={() => setClearOpen(true)}><Trash2 className="mr-2 h-4 w-4" />Limpar simulação</Button></div><Button className="bg-[#174A78]" disabled={saving || !dirty || week.STATUS === "FECHADO" || week.STATUS === "CANCELADO"} onClick={() => void save()}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Salvar simulação da semana</Button></div>

    <Sheet open={Boolean(selectedDay)} onOpenChange={(open) => !open && setSelectedDate(null)}><SheetContent side="right" className="w-full overflow-y-auto sm:max-w-[470px]"><SheetHeader><SheetTitle className="text-xl font-black text-[#102F53]">Simular previsão do dia</SheetTitle><SheetDescription className="font-bold">{selectedDay ? longDate(String(selectedDay.DATA)) : ""}</SheetDescription></SheetHeader>{selectedDay && <div className="mt-6 space-y-5"><div><p className="text-xs font-black uppercase text-[#526B82]">1. Escala atual</p><div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3"><Preview label="Animais da Escala" value={quantity.format(Number(selectedDay.ANIMAIS_ESCALA || 0))} /><Preview label="Média da Escala" value={`${decimal.format(Number(selectedDay.ARROBA_MEDIA_ESCALA || 0))} @`} /></div><p className="mt-2 text-xs text-[#71869A]">Somente leitura. Esta simulação não altera a Escala.</p></div><div><p className="mb-2 text-xs font-black uppercase text-[#526B82]">2. Complemento simulado</p><SimulationFields draft={editDraft} day={selectedDay} onChange={setEditDraft} /></div><div className="flex flex-col gap-2 border-t pt-4"><Button className="bg-[#174A78]" onClick={applyDay}><CheckCircle2 className="mr-2 h-4 w-4" />Aplicar simulação</Button>{drafts[String(selectedDay.DATA).slice(0, 10)] && <Button variant="ghost" className="text-red-700" onClick={removeDay}>Remover simulação deste dia</Button>}<Button variant="outline" onClick={() => setSelectedDate(null)}>Cancelar</Button></div></div>}</SheetContent></Sheet>

    <Dialog open={bulkOpen} onOpenChange={setBulkOpen}><DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle className="text-xl font-black text-[#173D6E]">Simular vários dias</DialogTitle><DialogDescription>Os dias selecionados recebem a mesma regra. Simulações existentes nesses dias serão substituídas, nunca acumuladas silenciosamente.</DialogDescription></DialogHeader><div className="space-y-4"><div className="flex flex-wrap gap-2">{days.map((day) => { const key = String(day.DATA).slice(0, 10); return <button type="button" key={key} onClick={() => setBulkSelected((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; })} className={`rounded-lg border px-3 py-2 text-xs font-black uppercase ${bulkSelected.has(key) ? "border-[#174A78] bg-[#EAF1F7] text-[#173D6E]" : "border-[#D4DEE7] text-[#60778D]"}`}>{dayName(key)}</button>; })}</div><div className="flex flex-wrap gap-2 text-xs"><Button size="sm" variant="ghost" onClick={() => setBulkSelected(new Set(days.filter((day) => { const value = weekday(String(day.DATA)); return value >= 1 && value <= 5; }).map((day) => String(day.DATA).slice(0, 10))))}>Dias úteis</Button><Button size="sm" variant="ghost" onClick={() => setBulkSelected(new Set(days.map((day) => String(day.DATA).slice(0, 10))))}>Todos os dias</Button><Button size="sm" variant="ghost" onClick={() => setBulkSelected(new Set())}>Limpar seleção</Button></div>{days[0] && <SimulationFields draft={bulkDraft} day={days[0]} onChange={setBulkDraft} />}<div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[680px] text-sm"><thead className="bg-[#E8EFF5] text-[#173D6E]"><tr><th className="p-2 text-left">Dia</th><th className="p-2 text-right">Escala</th><th className="p-2 text-right">Simulação atual</th><th className="p-2 text-right">Novo complemento</th><th className="p-2 text-right">Total previsto</th></tr></thead><tbody>{bulkPreview.map(({ day, preview }) => { const key = String(day.DATA).slice(0, 10); const current = calculateSimulationPreview(day, drafts[key]); return <tr key={key} className="border-t"><td className="p-2 font-black">{dayName(key)}</td><td className="p-2 text-right">{quantity.format(Number(day.ANIMAIS_ESCALA || 0))}</td><td className="p-2 text-right">+{quantity.format(current.simulatedAnimals)}</td><td className="p-2 text-right font-black text-amber-800">+{quantity.format(preview.simulatedAnimals)}</td><td className="p-2 text-right font-black text-[#173D6E]">{quantity.format(preview.totalAnimals)}</td></tr>; })}</tbody></table>{bulkPreview.length === 0 && <p className="p-5 text-center text-sm text-[#71869A]">Selecione pelo menos um dia.</p>}</div><div className="flex justify-end gap-6 rounded-lg bg-[#F5F8FA] p-3 text-sm font-black text-[#173D6E]"><span>Total adicional: {quantity.format(bulkPreview.reduce((sum, item) => sum + item.preview.simulatedAnimals, 0))}</span><span>Nova previsão semanal: {quantity.format(days.reduce((sum, day) => sum + (bulkSelected.has(String(day.DATA).slice(0, 10)) ? calculateSimulationPreview(day, bulkDraft) : calculateSimulationPreview(day, drafts[String(day.DATA).slice(0, 10)])).totalAnimals, 0))}</span></div></div><DialogFooter><Button variant="outline" onClick={() => setBulkOpen(false)}>Cancelar</Button><Button className="bg-[#174A78]" disabled={bulkPreview.length === 0} onClick={applyBulk}>Aplicar simulação</Button></DialogFooter></DialogContent></Dialog>

    <AlertDialog open={clearOpen} onOpenChange={setClearOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Limpar a simulação desta semana?</AlertDialogTitle><AlertDialogDescription>Somente os complementos simulados serão removidos. A Escala, os direcionamentos e a configuração de produção serão preservados. Clique em salvar para confirmar no banco.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction className="bg-red-700 hover:bg-red-800" onClick={() => { setDrafts(Object.fromEntries(days.map((day) => [String(day.DATA).slice(0, 10), null]))); setClearOpen(false); }}>Limpar complementos</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </CardContent></Card>;
}

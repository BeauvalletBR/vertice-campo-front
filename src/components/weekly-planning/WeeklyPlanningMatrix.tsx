import { Fragment, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Layers3,
  Loader2,
  PackagePlus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  type DistributionPayload,
  type WeeklyPlanningConfiguredProduct,
  type WeeklyPlanningContract,
  type AutomaticPlanningPreview,
  type WeeklyPlanningDay,
  type WeeklyPlanningItem,
  type WeeklyPlanningSubgroup,
  type WeeklyPlanningWeek,
  weeklyPlanningApi,
} from "@/services/weekly-planning";

type PieceKey = Exclude<keyof DistributionPayload, "observacao" | "versao">;
export type PlanningDestination = "CONTRATO" | "MI" | "SV";
type ViewMode = "PECAS" | "PESO";
type DestinationReferenceConfig = Record<
  string,
  { MI?: number; SV?: number }
>;

const DESTINATION_REFERENCE_STORAGE = "vertice-pcp-destination-references-v1";
const loadDestinationReferences = (): DestinationReferenceConfig => {
  try {
    return JSON.parse(
      localStorage.getItem(DESTINATION_REFERENCE_STORAGE) || "{}",
    ) as DestinationReferenceConfig;
  } catch {
    return {};
  }
};

export const WEEK_DAYS: Array<{
  key: PieceKey;
  label: string;
  weekday: number;
}> = [
  { key: "PECAS_SEG", label: "SEG", weekday: 1 },
  { key: "PECAS_TER", label: "TER", weekday: 2 },
  { key: "PECAS_QUA", label: "QUA", weekday: 3 },
  { key: "PECAS_QUI", label: "QUI", weekday: 4 },
  { key: "PECAS_SEX", label: "SEX", weekday: 5 },
  { key: "PECAS_SAB", label: "SÁB", weekday: 6 },
  { key: "PECAS_DOM", label: "DOM", weekday: 0 },
];

const kg = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const normalized = (value: unknown) =>
  String(value || "")
    .trim()
    .toLocaleUpperCase("pt-BR");
const weekday = (iso: string) => {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).getDay();
};
const dayLabel = (day?: WeeklyPlanningDay) =>
  day
    ? new Date(`${String(day.DATA).slice(0, 10)}T12:00:00`).toLocaleDateString(
        "pt-BR",
        { day: "2-digit", month: "2-digit" },
      )
    : "—";
const displayDate = (value?: string | null) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString(
        "pt-BR",
      )
    : "—";
const macroOrder = (macro?: string | null) =>
  macro === "DT DESOS" ? 1 : macro === "TR DESOS" ? 2 : 3;
const macroLabel = (macro?: string | null) =>
  macro === "DT DESOS"
    ? "DIANTEIRO"
    : macro === "TR DESOS"
      ? "TRASEIRO"
      : "OUTROS";
const destinationOf = (item: WeeklyPlanningItem): PlanningDestination =>
  item.DESTINO_TIPO || "CONTRATO";
const destinationLabel = (item: WeeklyPlanningItem) =>
  destinationOf(item) === "MI"
    ? "MI"
    : destinationOf(item) === "SV"
      ? "Sem venda"
      : item.NROCONTRATO;
const emptyDistribution = (): DistributionPayload => ({
  PECAS_SEG: 0,
  PECAS_TER: 0,
  PECAS_QUA: 0,
  PECAS_QUI: 0,
  PECAS_SEX: 0,
  PECAS_SAB: 0,
  PECAS_DOM: 0,
});
const itemDistribution = (item: WeeklyPlanningItem): DistributionPayload => ({
  PECAS_SEG: Number(item.PECAS_SEG || 0),
  PECAS_TER: Number(item.PECAS_TER || 0),
  PECAS_QUA: Number(item.PECAS_QUA || 0),
  PECAS_QUI: Number(item.PECAS_QUI || 0),
  PECAS_SEX: Number(item.PECAS_SEX || 0),
  PECAS_SAB: Number(item.PECAS_SAB || 0),
  PECAS_DOM: Number(item.PECAS_DOM || 0),
  observacao: item.OBSERVACAO || "",
  versao: item.VERSAO,
});
export const planningWeightPerPiece = (
  day: WeeklyPlanningDay | undefined,
  yieldPct: number,
  macro?: string | null,
) => {
  const animals = Number(day?.ANIMAIS_TOTAL || 0);
  if (animals <= 0) return 0;
  const base =
    macro === "TR DESOS"
      ? day?.PESO_MEDIO_TRASEIRO_PECA_KG
      : macro === "DT DESOS"
        ? day?.PESO_MEDIO_DIANTEIRO_PECA_KG
        : day?.PESO_MEDIO_PONTA_AGULHA_PECA_KG;
  return (
    Number(base ?? Number(day?.PESO_CARCACA_LIQUIDO_KG || 0) / (animals * 2)) *
    (yieldPct / 100)
  );
};

interface Props {
  week: WeeklyPlanningWeek;
  subgroups: WeeklyPlanningSubgroup[];
  contracts: WeeklyPlanningContract[];
  products: WeeklyPlanningConfiguredProduct[];
  destinationsConfigured: boolean;
  automaticConfigured: boolean;
  locked: boolean;
  onAdd: (
    destination: PlanningDestination,
    contractId: number | null,
    productId: number | null,
    weight: number,
    distribution: DistributionPayload,
    subgroup: string,
  ) => Promise<void>;
  onAutomaticConfirmed: () => Promise<void>;
  onUpdate: (
    item: WeeklyPlanningItem,
    distribution: DistributionPayload,
  ) => Promise<void>;
  onDelete: (id: number, deleteOperation?: boolean) => Promise<void>;
}

export function WeeklyPlanningMatrix({
  week,
  subgroups,
  contracts,
  products,
  destinationsConfigured,
  automaticConfigured,
  locked,
  onAdd,
  onAutomaticConfirmed,
  onUpdate,
  onDelete,
}: Props) {
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("TODOS");
  const [destinationFilter, setDestinationFilter] = useState("TODOS");
  const [viewMode, setViewMode] = useState<ViewMode>("PECAS");
  const [onlyRemaining, setOnlyRemaining] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedCell, setSelectedCell] = useState<{
    subgroup: WeeklyPlanningSubgroup;
    dayKey: PieceKey;
  } | null>(null);
  const days = useMemo(
    () =>
      Object.fromEntries(
        WEEK_DAYS.map(({ key, weekday: target }) => [
          key,
          week.DIAS_PRODUCAO.find(
            (day) => weekday(String(day.DATA)) === target,
          ),
        ]),
      ) as Record<PieceKey, WeeklyPlanningDay | undefined>,
    [week.DIAS_PRODUCAO],
  );
  const rows = useMemo(() => {
    const term = normalized(search);
    return subgroups
      .filter(
        (subgroup) =>
          groupFilter === "TODOS" || macroLabel(subgroup.MACRO) === groupFilter,
      )
      .filter(
        (subgroup) =>
          !term ||
          normalized(subgroup.SUBGRUPO_GER_REND).includes(term) ||
          week.ITENS.some(
            (item) =>
              normalized(item.SUBGRUPO_GER_REND) ===
                normalized(subgroup.SUBGRUPO_GER_REND) &&
              normalized(
                `${item.NROCONTRATO} ${item.CLIENTE} ${item.DESCRICAO_PRODUTO}`,
              ).includes(term),
          ),
      )
      .filter(
        (subgroup) =>
          destinationFilter === "TODOS" ||
          week.ITENS.some(
            (item) =>
              normalized(item.SUBGRUPO_GER_REND) ===
                normalized(subgroup.SUBGRUPO_GER_REND) &&
              destinationOf(item) === destinationFilter,
          ),
      )
      .sort(
        (a, b) =>
          macroOrder(a.MACRO) - macroOrder(b.MACRO) ||
          a.SUBGRUPO_GER_REND.localeCompare(b.SUBGRUPO_GER_REND, "pt-BR"),
      );
  }, [destinationFilter, groupFilter, search, subgroups, week.ITENS]);
  const cellData = (subgroup: WeeklyPlanningSubgroup, key: PieceKey) => {
    const day = days[key];
    const available = Number(day?.PECAS_DISPONIVEIS || 0);
    const items = week.ITENS.filter(
      (item) =>
        normalized(item.SUBGRUPO_GER_REND) ===
          normalized(subgroup.SUBGRUPO_GER_REND) && Number(item[key] || 0) > 0,
    );
    const assigned = items.reduce(
      (sum, item) => sum + Number(item[key] || 0),
      0,
    );
    const remaining = available - assigned;
    return {
      day,
      available,
      items,
      assigned,
      remaining,
      estimatedWeight:
        Math.max(0, remaining) *
        planningWeightPerPiece(
          day,
          Number(subgroup.RENDIMENTO_REFERENCIA_PCT || 0),
          subgroup.MACRO,
        ),
    };
  };
  const visibleRows = onlyRemaining
    ? rows.filter((subgroup) =>
        WEEK_DAYS.some(({ key }) => cellData(subgroup, key).remaining > 0.001),
      )
    : rows;
  return (
    <>
      <div className="overflow-hidden rounded-xl border border-[#C4D3DF] bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#D4E0E9] bg-white p-3">
          <label className="relative min-w-[260px] flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-[#71869A]" />
            <Input
              className="h-10 pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Pesquisar corte, produto ou contrato"
            />
          </label>
          <select
            className="h-10 rounded-md border border-input bg-white px-3 text-sm font-bold"
            value={groupFilter}
            onChange={(event) => setGroupFilter(event.target.value)}
          >
            <option value="TODOS">Todos os grupos</option>
            <option value="DIANTEIRO">Dianteiro</option>
            <option value="TRASEIRO">Traseiro</option>
          </select>
          <select
            className="h-10 rounded-md border border-input bg-white px-3 text-sm font-bold"
            value={destinationFilter}
            onChange={(event) => setDestinationFilter(event.target.value)}
          >
            <option value="TODOS">Todos os destinos</option>
            <option value="CONTRATO">Contrato</option>
            <option value="MI">MI</option>
            <option value="SV">Sem venda</option>
          </select>
          <div className="flex h-10 overflow-hidden rounded-md border border-[#BFCFDC]">
            <button
              type="button"
              onClick={() => setViewMode("PECAS")}
              className={`px-5 text-sm font-black ${viewMode === "PECAS" ? "bg-[#174A78] text-white" : "bg-white text-[#49667F]"}`}
            >
              Peças
            </button>
            <button
              type="button"
              onClick={() => setViewMode("PESO")}
              className={`px-5 text-sm font-black ${viewMode === "PESO" ? "bg-[#174A78] text-white" : "bg-white text-[#49667F]"}`}
            >
              Peso
            </button>
          </div>
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-md border border-[#C4D3DF] px-3 text-xs font-black text-[#49667F]">
            <input
              type="checkbox"
              checked={onlyRemaining}
              onChange={(event) => setOnlyRemaining(event.target.checked)}
              className="h-4 w-4 accent-[#174A78]"
            />
            Somente sem destino
          </label>
        </div>
        <div className="max-h-[calc(100vh-330px)] overflow-auto">
          <div className="min-w-[1180px]">
            <div
              className="sticky top-0 z-30 grid border-b border-[#B9C9D6] bg-[#EAF1F7]"
              style={{
                gridTemplateColumns: "220px repeat(7, minmax(135px, 1fr))",
              }}
            >
              <div className="sticky left-0 z-40 flex items-center bg-[#EAF1F7] px-4 py-3 text-xs font-black uppercase text-[#173D6E]">
                Corte
              </div>
              {WEEK_DAYS.map(({ key, label }) => {
                const day = days[key];
                const inactive = Number(day?.ANIMAIS_TOTAL || 0) <= 0;
                return (
                  <div
                    key={key}
                    className={`border-l border-[#C7D5E0] px-2 py-2 text-center ${inactive ? "bg-slate-100 text-slate-400" : "text-[#173D6E]"}`}
                  >
                    <p className="text-xs font-black">
                      {label} · {dayLabel(day)}
                    </p>
                    {inactive ? (
                      <p className="mt-1 text-[10px] font-bold">Sem produção</p>
                    ) : (
                      <>
                        <p className="mt-1 text-[10px] font-bold">
                          {quantity.format(Number(day?.ANIMAIS_TOTAL || 0))}{" "}
                          animais
                        </p>
                        <p className="text-[10px] font-bold">
                          {quantity.format(
                            Number(day?.ARROBA_MEDIA_TOTAL || 0),
                          )}{" "}
                          @ média
                        </p>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {["DIANTEIRO", "TRASEIRO", "OUTROS"].map((macro) => {
              const macroRows = visibleRows.filter(
                (row) => macroLabel(row.MACRO) === macro,
              );
              if (!macroRows.length) return null;
              const isCollapsed = collapsed.has(macro);
              return (
                <Fragment key={macro}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((current) => {
                        const next = new Set(current);
                        if (next.has(macro)) next.delete(macro);
                        else next.add(macro);
                        return next;
                      })
                    }
                    className="sticky left-0 z-20 flex w-full items-center gap-2 border-y border-[#C7D5E0] bg-[#DCE6EE] px-4 py-2 text-left text-xs font-black text-[#173D6E]"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                    {macro}
                  </button>
                  {!isCollapsed &&
                    macroRows.map((subgroup, rowIndex) => (
                      <div
                        key={subgroup.SUBGRUPO_GER_REND}
                        className="grid border-b border-[#D6E1E9]"
                        style={{
                          gridTemplateColumns:
                            "220px repeat(7, minmax(135px, 1fr))",
                        }}
                      >
                        <div
                          className={`sticky left-0 z-10 flex items-center border-r border-[#C3D1DC] px-4 py-3 text-sm font-black text-[#173D6E] ${rowIndex % 2 ? "bg-[#F4F7FA]" : "bg-white"}`}
                        >
                          {subgroup.SUBGRUPO_GER_REND}
                        </div>
                        {WEEK_DAYS.map(({ key }) => {
                          const cell = cellData(subgroup, key);
                          const inactive =
                            Number(cell.day?.ANIMAIS_TOTAL || 0) <= 0;
                          const over = cell.remaining < -0.001;
                          const complete =
                            cell.available > 0 &&
                            Math.abs(cell.remaining) <= 0.001;
                          const partial =
                            cell.assigned > 0 && cell.remaining > 0;
                          const first = cell.items[0];
                          const tone = inactive
                            ? "bg-slate-50 text-slate-400"
                            : over
                              ? "bg-red-50 ring-1 ring-inset ring-red-300"
                              : complete
                                ? "bg-emerald-50"
                                : partial
                                  ? "bg-amber-50"
                                  : "bg-white";
                          const value =
                            viewMode === "PECAS"
                              ? `${quantity.format(Math.max(0, cell.remaining))} pç livres`
                              : `${kg.format(cell.estimatedWeight)} kg livres`;
                          return (
                            <button
                              type="button"
                              key={key}
                              disabled={inactive}
                              onClick={() =>
                                setSelectedCell({ subgroup, dayKey: key })
                              }
                              className={`min-h-[70px] border-l border-[#D6E1E9] p-2 text-left transition hover:ring-2 hover:ring-inset hover:ring-[#4C7BA4] disabled:cursor-default ${tone}`}
                              title={cell.items
                                .map(
                                  (item) =>
                                    `${destinationLabel(item)} · ${item.SEQPRODUTO} · ${quantity.format(Number(item[key] || 0))} peças`,
                                )
                                .join("\n")}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`truncate text-[11px] font-black ${first ? "text-[#173D6E]" : "text-[#60778D]"}`}
                                >
                                  {inactive
                                    ? "—"
                                    : first
                                      ? destinationLabel(first)
                                      : "Sem destino"}
                                </span>
                                {cell.items.length > 1 && (
                                  <span className="rounded border border-blue-300 bg-white px-1 text-[9px] font-black text-blue-700">
                                    +{cell.items.length - 1}
                                  </span>
                                )}
                                {complete && (
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                )}
                              </div>
                              {!inactive && (
                                <p
                                  className={`mt-1 text-[11px] font-bold ${over ? "text-red-700" : complete ? "text-emerald-800" : partial ? "text-amber-900" : "text-[#526B82]"}`}
                                >
                                  {over
                                    ? `${quantity.format(Math.abs(cell.remaining))} pç acima`
                                    : complete
                                      ? "Completo"
                                      : value}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                </Fragment>
              );
            })}
          </div>
        </div>
      </div>
      <DirectionSheet
        open={Boolean(selectedCell)}
        onClose={() => setSelectedCell(null)}
        week={week}
        cell={selectedCell}
        day={selectedCell ? days[selectedCell.dayKey] : undefined}
        contracts={contracts}
        products={products}
        destinationsConfigured={destinationsConfigured}
        automaticConfigured={automaticConfigured}
        locked={locked}
        onAdd={onAdd}
        onAutomaticConfirmed={onAutomaticConfirmed}
        onUpdate={onUpdate}
        onDelete={onDelete}
      />
    </>
  );
}

function DirectionSheet({
  open,
  onClose,
  week,
  cell,
  day,
  contracts,
  products,
  destinationsConfigured,
  automaticConfigured,
  locked,
  onAdd,
  onAutomaticConfirmed,
  onUpdate,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  week: WeeklyPlanningWeek;
  cell: { subgroup: WeeklyPlanningSubgroup; dayKey: PieceKey } | null;
  day?: WeeklyPlanningDay;
  contracts: WeeklyPlanningContract[];
  products: WeeklyPlanningConfiguredProduct[];
  destinationsConfigured: boolean;
  automaticConfigured: boolean;
  locked: boolean;
  onAdd: Props["onAdd"];
  onAutomaticConfirmed: Props["onAutomaticConfirmed"];
  onUpdate: Props["onUpdate"];
  onDelete: Props["onDelete"];
}) {
  const [destination, setDestination] =
    useState<PlanningDestination>("CONTRATO");
  const [contractId, setContractId] = useState("");
  const [contractSearch, setContractSearch] = useState("");
  const [productId, setProductId] = useState("");
  const [pieces, setPieces] = useState(0);
  const [repeatDays, setRepeatDays] = useState<Set<PieceKey>>(new Set());
  const [saving, setSaving] = useState(false);
  const [automaticContracts, setAutomaticContracts] = useState<Set<number>>(
    new Set(),
  );
  const [preview, setPreview] = useState<AutomaticPlanningPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [continueDays, setContinueDays] = useState(true);
  const [includeOtherCuts, setIncludeOtherCuts] = useState(true);
  const [suggestionContractId, setSuggestionContractId] = useState<
    number | null
  >(null);
  const [hiddenContractsBySubgroup, setHiddenContractsBySubgroup] = useState<
    Record<string, Set<number>>
  >({});
  const [pendingHideContractId, setPendingHideContractId] = useState<
    number | null
  >(null);
  const [pendingHideAll, setPendingHideAll] = useState(false);
  const [selectedDayKey, setSelectedDayKey] = useState<PieceKey>("PECAS_SEG");
  const [destinationReferences, setDestinationReferences] =
    useState<DestinationReferenceConfig>(loadDestinationReferences);
  useEffect(() => {
    setAutomaticContracts(new Set());
    setPreview(null);
    setContractId("");
    setContractSearch("");
    setProductId("");
    setPieces(0);
    if (cell?.dayKey) setSelectedDayKey(cell.dayKey);
  }, [cell?.dayKey, cell?.subgroup.SUBGRUPO_GER_REND]);
  const targetSubgroup = cell?.subgroup.SUBGRUPO_GER_REND || "";
  const groupContracts = contracts
    .map((contract) => ({
      ...contract,
      PRODUTOS: contract.PRODUTOS.filter(
        (product) =>
          normalized(product.SUBGRUPO_GER_REND) === normalized(targetSubgroup),
      ),
    }))
    .filter((contract) => contract.PRODUTOS.length)
    .sort(
      (a, b) =>
        Number(!a.DTA_EMBARQUE) - Number(!b.DTA_EMBARQUE) ||
        String(a.DTA_EMBARQUE || "9999").localeCompare(
          String(b.DTA_EMBARQUE || "9999"),
        ) ||
        String(a.NROCONTRATO).localeCompare(String(b.NROCONTRATO), "pt-BR"),
    );
  const destinationProductChoices = products
    .filter(
      (product) =>
        product.SELECIONADO === "S" &&
        normalized(product.SUBGRUPO_GER_REND) === normalized(targetSubgroup),
    )
    .sort((left, right) => left.SEQPRODUTO - right.SEQPRODUTO);
  const legacyReferenceConfigKey = normalized(targetSubgroup);
  const referenceConfigKey = `${normalized(cell?.subgroup.MACRO)}::${legacyReferenceConfigKey}`;
  const savedDestinationReferences =
    destinationReferences[referenceConfigKey] ||
    destinationReferences[legacyReferenceConfigKey];
  const existingMiReference = week.ITENS.find(
    (item) =>
      destinationOf(item) === "MI" &&
      normalized(item.SUBGRUPO_GER_REND) === normalized(targetSubgroup),
  )?.SEQPRODUTO;
  const existingSvReference = week.ITENS.find(
    (item) =>
      destinationOf(item) === "SV" &&
      normalized(item.SUBGRUPO_GER_REND) === normalized(targetSubgroup),
  )?.SEQPRODUTO;
  const miReferenceId = Number(
    savedDestinationReferences?.MI ||
      existingMiReference ||
      destinationProductChoices[0]?.SEQPRODUTO ||
      0,
  );
  const svReferenceId = Number(
    savedDestinationReferences?.SV ||
      existingSvReference ||
      destinationProductChoices[0]?.SEQPRODUTO ||
      0,
  );
  const subgroupVisibilityKey = `${week.ID_SEMANA}::${normalized(targetSubgroup)}`;
  const hiddenContractIds =
    hiddenContractsBySubgroup[subgroupVisibilityKey] || new Set<number>();
  const visibleContractIds = new Set(
    groupContracts
      .filter((contract) => !hiddenContractIds.has(contract.SEQCONTRATO))
      .map((contract) => contract.SEQCONTRATO),
  );
  if (!cell) return null;
  const items = week.ITENS.filter(
    (item) =>
      normalized(item.SUBGRUPO_GER_REND) ===
        normalized(cell.subgroup.SUBGRUPO_GER_REND) &&
      (destinationOf(item) !== "CONTRATO" ||
        visibleContractIds.has(Number(item.SEQCONTRATO || 0))) &&
      Number(item[selectedDayKey] || 0) > 0,
  );
  const selectedDayDefinition = WEEK_DAYS.find(
    (entry) => entry.key === selectedDayKey,
  );
  const selectedProductionDay = selectedDayDefinition
    ? week.DIAS_PRODUCAO.find(
        (entry) =>
          weekday(String(entry.DATA)) === selectedDayDefinition.weekday,
      )
    : day;
  const available = Number(selectedProductionDay?.PECAS_DISPONIVEIS || 0);
  const assigned = items.reduce(
    (sum, item) => sum + Number(item[selectedDayKey] || 0),
    0,
  );
  const remaining = available - assigned;
  const eligibleContracts = groupContracts.filter(
    (contract) =>
      Number(
        contract.GRUPOS?.find(
          (group) =>
            normalized(group.SUBGRUPO_GER_REND) ===
            normalized(cell.subgroup.SUBGRUPO_GER_REND),
        )?.SALDO_A_PLANEJAR ??
          contract.PRODUTOS.reduce(
            (sum, product) => sum + Number(product.SALDO_A_PLANEJAR || 0),
            0,
          ),
      ) > 0,
  );
  const filteredContracts = eligibleContracts.filter(
    (contract) =>
      !contractSearch.trim() ||
      normalized(`${contract.NROCONTRATO} ${contract.CLIENTE}`).includes(
        normalized(contractSearch),
      ),
  );
  const selectedContract = eligibleContracts.find(
    (contract) => contract.SEQCONTRATO === Number(contractId),
  );
  const setContractVisibility = (seqcontrato: number, visible: boolean) =>
    setHiddenContractsBySubgroup((current) => {
      const nextHidden = new Set(current[subgroupVisibilityKey] || []);
      if (visible) nextHidden.delete(seqcontrato);
      else nextHidden.add(seqcontrato);
      return { ...current, [subgroupVisibilityKey]: nextHidden };
    });
  const setAllContractsVisibility = (visible: boolean) =>
    setHiddenContractsBySubgroup((current) => ({
      ...current,
      [subgroupVisibilityKey]: visible
        ? new Set<number>()
        : new Set(groupContracts.map((contract) => contract.SEQCONTRATO)),
    }));
  const groupHasPlanning = groupContracts.some((contract) =>
    week.ITENS.some(
      (item) =>
        Number(item.SEQCONTRATO || 0) === contract.SEQCONTRATO &&
        normalized(item.SUBGRUPO_GER_REND) === normalized(targetSubgroup) &&
        WEEK_DAYS.some(({ key }) => Number(item[key] || 0) > 0),
    ),
  );
  const requestHideAllContracts = () => {
    if (groupHasPlanning) setPendingHideAll(true);
    else setAllContractsVisibility(false);
  };
  const requestContractVisibility = (seqcontrato: number, visible: boolean) => {
    if (visible) return setContractVisibility(seqcontrato, true);
    const hasPlanning = week.ITENS.some(
      (item) =>
        Number(item.SEQCONTRATO || 0) === seqcontrato &&
        normalized(item.SUBGRUPO_GER_REND) ===
          normalized(cell.subgroup.SUBGRUPO_GER_REND) &&
        WEEK_DAYS.some(({ key }) => Number(item[key] || 0) > 0),
    );
    if (hasPlanning) setPendingHideContractId(seqcontrato);
    else setContractVisibility(seqcontrato, false);
  };
  const catalogProducts =
    destination === "CONTRATO"
      ? selectedContract?.PRODUTOS || []
      : products.filter(
          (product) =>
            product.SELECIONADO === "S" &&
            normalized(product.SUBGRUPO_GER_REND) ===
              normalized(cell.subgroup.SUBGRUPO_GER_REND),
        );
  const selectedProduct = catalogProducts.find(
    (product) => product.SEQPRODUTO === Number(productId),
  );
  const yieldPct = Number(
    selectedProduct?.RENDIMENTO_PCT ||
      cell.subgroup.RENDIMENTO_REFERENCIA_PCT ||
      0,
  );
  const dayByKey = (key: PieceKey) => {
    const definition = WEEK_DAYS.find((entry) => entry.key === key);
    return definition
      ? week.DIAS_PRODUCAO.find(
          (entry) => weekday(String(entry.DATA)) === definition.weekday,
        )
      : undefined;
  };
  const changeDestinationReference = async (
    destinationType: "MI" | "SV",
    seqproduto: number,
  ) => {
    const nextConfig: DestinationReferenceConfig = {
      ...destinationReferences,
      [referenceConfigKey]: {
        ...savedDestinationReferences,
        [destinationType]: seqproduto,
      },
    };
    setDestinationReferences(nextConfig);
    localStorage.setItem(
      DESTINATION_REFERENCE_STORAGE,
      JSON.stringify(nextConfig),
    );
    const existing = week.ITENS.filter(
      (item) =>
        destinationOf(item) === destinationType &&
        normalized(item.SUBGRUPO_GER_REND) === normalized(targetSubgroup),
    );
    if (!existing.length || existing.every((item) => item.SEQPRODUTO === seqproduto))
      return;
    const product = destinationProductChoices.find(
      (item) => item.SEQPRODUTO === seqproduto,
    );
    if (!product) return;
    const distribution = emptyDistribution();
    WEEK_DAYS.forEach(({ key }) => {
      distribution[key] = existing.reduce(
        (sum, item) => sum + Number(item[key] || 0),
        0,
      );
    });
    const totalPieces = WEEK_DAYS.reduce(
      (sum, { key }) => sum + Number(distribution[key] || 0),
      0,
    );
    if (totalPieces <= 0) return;
    const projectedWeight = WEEK_DAYS.reduce(
      (sum, { key }) =>
        sum +
        Number(distribution[key] || 0) *
          planningWeightPerPiece(
            dayByKey(key),
            Number(product.RENDIMENTO_PCT || 0),
            product.MACRO,
          ),
      0,
    );
    setSaving(true);
    try {
      for (const item of existing) await onDelete(item.ID_ITEM, false);
      await onAdd(
        destinationType,
        null,
        seqproduto,
        projectedWeight,
        distribution,
        targetSubgroup,
      );
      toast.success(
        `Referência de ${destinationType === "MI" ? "MI" : "Sem venda"} alterada sem perder as peças planejadas.`,
      );
    } finally {
      setSaving(false);
    }
  };
  const selectedGroup = selectedContract?.GRUPOS?.find(
    (group) =>
      normalized(group.SUBGRUPO_GER_REND) ===
      normalized(cell.subgroup.SUBGRUPO_GER_REND),
  );
  const contractBalance = Number(
    selectedGroup?.SALDO_A_PLANEJAR ??
      selectedContract?.PRODUTOS.reduce(
        (sum, product) => sum + Number(product.SALDO_A_PLANEJAR || 0),
        0,
      ) ??
      0,
  );
  const automaticContractPlan = (() => {
    const distribution = emptyDistribution();
    const lines: Array<{
      key: PieceKey;
      label: string;
      pieces: number;
      weight: number;
    }> = [];
    let remainingWeight = contractBalance;
    if (
      destination !== "CONTRATO" ||
      !selectedContract ||
      !selectedProduct ||
      yieldPct <= 0 ||
      remainingWeight <= 0
    )
      return {
        distribution,
        lines,
        totalPieces: 0,
        totalWeight: 0,
        remainingWeight,
      };
    const startIndex = Math.max(
      0,
      WEEK_DAYS.findIndex((entry) => entry.key === selectedDayKey),
    );
    for (let index = startIndex; index < WEEK_DAYS.length; index += 1) {
      const definition = WEEK_DAYS[index];
      const productionDay = dayByKey(definition.key);
      if (Number(productionDay?.ANIMAIS_TOTAL || 0) <= 0) continue;
      const used = week.ITENS.filter(
        (item) =>
          normalized(item.SUBGRUPO_GER_REND) ===
          normalized(cell.subgroup.SUBGRUPO_GER_REND),
      ).reduce((sum, item) => sum + Number(item[definition.key] || 0), 0);
      const freePieces = Math.max(
        0,
        Math.floor(Number(productionDay?.PECAS_DISPONIVEIS || 0) - used),
      );
      const weightPerPiece = planningWeightPerPiece(
        productionDay,
        yieldPct,
        cell.subgroup.MACRO,
      );
      const allowedByBalance =
        weightPerPiece > 0
          ? Math.floor((remainingWeight + 0.000001) / weightPerPiece)
          : 0;
      const allocatedPieces = Math.min(freePieces, allowedByBalance);
      if (allocatedPieces <= 0) continue;
      const allocatedWeight = allocatedPieces * weightPerPiece;
      distribution[definition.key] = allocatedPieces;
      lines.push({
        key: definition.key,
        label: definition.label,
        pieces: allocatedPieces,
        weight: allocatedWeight,
      });
      remainingWeight = Math.max(0, remainingWeight - allocatedWeight);
      if (remainingWeight <= 0.001) break;
    }
    return {
      distribution,
      lines,
      totalPieces: lines.reduce((sum, line) => sum + line.pieces, 0),
      totalWeight: lines.reduce((sum, line) => sum + line.weight, 0),
      remainingWeight,
    };
  })();
  const selectedDayKeys = [
    selectedDayKey,
    ...[...repeatDays].filter((key) => key !== selectedDayKey),
  ];
  const projectedWeight =
    destination === "CONTRATO"
      ? automaticContractPlan.totalWeight
      : selectedDayKeys.reduce(
          (sum, key) =>
            sum +
            pieces *
              planningWeightPerPiece(
                dayByKey(key),
                yieldPct,
                cell.subgroup.MACRO,
              ),
          0,
        );
  const suggestOtherProducts = async (seqcontrato: number) => {
    if (seqcontrato && day) setSuggestionContractId(seqcontrato);
  };
  const generateOtherProducts = async (seqcontrato: number) => {
    if (!seqcontrato || !day) return;
    setSuggestionContractId(null);
    setPreviewLoading(true);
    try {
      const result = await weeklyPlanningApi.previewAutomatic(week.ID_SEMANA, {
        subgrupo_ger_rend: cell.subgroup.SUBGRUPO_GER_REND,
        data_inicio: String(day.DATA).slice(0, 10),
        seqcontratos: [seqcontrato],
        continuar_proximos_dias: true,
        incluir_outros_subgrupos: true,
      });
      setPreview(result);
      if (result.ITENS.length)
        toast.info("Sugestão dos outros produtos pronta para conferência.");
      else
        toast.info(
          "Não há outros produtos com saldo e capacidade para sugerir.",
        );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível sugerir os outros produtos.",
      );
    } finally {
      setPreviewLoading(false);
    }
  };
  const confirm = async () => {
    if (
      destination === "CONTRATO" &&
      (!selectedProduct || automaticContractPlan.totalPieces <= 0)
    )
      return;
    if (
      destination !== "CONTRATO" &&
      (pieces <= 0 || pieces > Math.max(0, remaining))
    )
      return;
    const product = selectedProduct || null;
    const existing = product
      ? week.ITENS.find(
          (item) =>
            destinationOf(item) === destination &&
            Number(item.SEQCONTRATO || 0) ===
              (destination === "CONTRATO" ? Number(contractId) : 0) &&
            item.SEQPRODUTO === product.SEQPRODUTO,
        )
      : undefined;
    const newDistribution =
      destination === "CONTRATO"
        ? automaticContractPlan.distribution
        : (() => {
            const value = emptyDistribution();
            selectedDayKeys.forEach((key) => {
              value[key] = pieces;
            });
            return value;
          })();
    setSaving(true);
    try {
      if (existing) {
        const distribution = itemDistribution(existing);
        WEEK_DAYS.forEach(({ key }) => {
          distribution[key] =
            Number(distribution[key] || 0) + Number(newDistribution[key] || 0);
        });
        await onUpdate(existing, distribution);
      } else {
        await onAdd(
          destination,
          destination === "CONTRATO" ? Number(contractId) : null,
          product?.SEQPRODUTO || null,
          projectedWeight,
          newDistribution,
          cell.subgroup.SUBGRUPO_GER_REND,
        );
      }
      if (destination === "CONTRATO")
        await suggestOtherProducts(Number(contractId));
      setPieces(0);
      setProductId("");
      setRepeatDays(new Set());
      if (destination === "CONTRATO") {
        setContractId("");
        setContractSearch("");
        toast.success(
          "Contrato distribuído. Você já pode selecionar o próximo contrato para o peso que continuar livre.",
        );
      }
    } finally {
      setSaving(false);
    }
  };
  const generatePreview = async () => {
    if (!day) return;
    setPreviewLoading(true);
    try {
      const result = await weeklyPlanningApi.previewAutomatic(week.ID_SEMANA, {
        subgrupo_ger_rend: cell.subgroup.SUBGRUPO_GER_REND,
        data_inicio: String(day.DATA).slice(0, 10),
        seqcontratos: [...automaticContracts],
        continuar_proximos_dias: continueDays,
        incluir_outros_subgrupos: includeOtherCuts,
      });
      setPreview(result);
      if (!result.ITENS.length)
        toast.info(
          "Não há saldo que caiba na capacidade restante a partir deste dia.",
        );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar a prévia.",
      );
    } finally {
      setPreviewLoading(false);
    }
  };
  const confirmPreview = async () => {
    if (!preview?.ITENS.length) return;
    setSaving(true);
    try {
      const result = await weeklyPlanningApi.confirmAutomatic(
        week.ID_SEMANA,
        preview,
      );
      toast.success(result.message);
      setPreview(null);
      await onAutomaticConfirmed();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível confirmar a prévia.",
      );
    } finally {
      setSaving(false);
    }
  };
  const suggestionContract = contracts.find(
    (contract) => contract.SEQCONTRATO === suggestionContractId,
  );
  const pendingHideContract = contracts.find(
    (contract) => contract.SEQCONTRATO === pendingHideContractId,
  );
  return (
    <>
      <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto p-0 sm:max-w-[96vw]"
        >
          <SheetHeader className="border-b border-[#D6E1E9] p-5 pr-12">
            <div className="flex flex-wrap items-center gap-4">
              <div className="rounded-xl bg-[#173D6E] px-5 py-3 text-white">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-100">
                  Grupo de produto
                </p>
                <p className="text-3xl font-black">
                  {cell.subgroup.SUBGRUPO_GER_REND}
                </p>
                <p className="text-xs font-bold text-blue-100">
                  {macroLabel(cell.subgroup.MACRO)}
                </p>
              </div>
              <div>
                <SheetTitle className="text-xl font-black text-[#102F53]">
                  Gerenciar produção por dia e contrato
                </SheetTitle>
                <SheetDescription className="mt-1 font-bold text-[#526B82]">
                  Ajuste peças ou peso por contrato. O saldo livre pode ser
                  atribuído imediatamente a outro contrato.
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>
          <div className="space-y-5 p-5">
            <div className="grid grid-cols-3 gap-2">
              <MiniMetric
                label="Disponível"
                value={`${quantity.format(available)} pç`}
              />
              <MiniMetric
                label="Planejado"
                value={`${quantity.format(assigned)} pç`}
                tone="green"
              />
              <MiniMetric
                label="Restante"
                value={`${quantity.format(Math.max(0, remaining))} pç`}
                tone={remaining < 0 ? "red" : "amber"}
              />
            </div>
            <section className="rounded-xl border border-[#A9B7C2] bg-[#E7ECEF] p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-[#173D6E]">
                    Referências das linhas padrão
                  </h3>
                  <p className="text-[10px] font-semibold text-[#60778D]">
                    O produto escolhido fornece somente o rendimento usado para
                    converter peças em peso.
                  </p>
                </div>
                <span className="rounded-full bg-[#173D6E] px-2.5 py-1 text-[9px] font-black text-white">
                  {cell.subgroup.SUBGRUPO_GER_REND}
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {(
                  [
                    ["MI", "Mercado Interno", miReferenceId],
                    ["SV", "Sem venda", svReferenceId],
                  ] as Array<["MI" | "SV", string, number]>
                ).map(([type, label, selectedId]) => (
                  <label key={type} className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase text-[#173D6E]">
                      Produto de referência — {label}
                    </span>
                    <select
                      value={selectedId || ""}
                      disabled={locked || saving || !destinationProductChoices.length}
                      onChange={(event) =>
                        void changeDestinationReference(
                          type,
                          Number(event.target.value),
                        )
                      }
                      className="h-10 w-full rounded-md border border-[#A9B7C2] bg-white px-3 text-xs font-bold text-[#173D6E]"
                    >
                      <option value="">Selecione código, produto e rendimento</option>
                      {destinationProductChoices.map((product) => (
                        <option key={product.SEQPRODUTO} value={product.SEQPRODUTO}>
                          {product.SEQPRODUTO} · {product.PRODUTO} · rendimento {kg.format(Number(product.RENDIMENTO_PCT || 0))}%
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </section>
            <WeeklyAllocationEditor
              week={week}
              subgroup={cell.subgroup}
              activeDayKey={selectedDayKey}
              onActiveDayChange={setSelectedDayKey}
              contracts={contracts}
              configuredProducts={destinationProductChoices}
              destinationReferenceIds={{ MI: miReferenceId, SV: svReferenceId }}
              visibleContractIds={visibleContractIds}
              locked={locked}
              onAdd={onAdd}
              onUpdate={onUpdate}
              onDelete={onDelete}
              onSuggestOthers={suggestOtherProducts}
            />
            {!locked && (
              <section className="border-t border-[#D6E1E9] pt-4">
                <h3 className="mb-3 text-sm font-black text-[#173D6E]">
                  Novo direcionamento
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  {(["CONTRATO"] as PlanningDestination[]).map(
                    (type) => (
                      <Button
                        type="button"
                        key={type}
                        variant={destination === type ? "default" : "outline"}
                        disabled={
                          type !== "CONTRATO" && !destinationsConfigured
                        }
                        onClick={() => {
                          setDestination(type);
                          setContractId("");
                          setProductId("");
                          setPreview(null);
                        }}
                        className={destination === type ? "bg-[#174A78]" : ""}
                      >
                        {type === "CONTRATO" ? (
                          <PackagePlus className="mr-1 h-4 w-4" />
                        ) : type === "MI" ? (
                          <Layers3 className="mr-1 h-4 w-4" />
                        ) : (
                          <Boxes className="mr-1 h-4 w-4" />
                        )}
                        {type === "CONTRATO"
                          ? "Contrato"
                          : type === "MI"
                            ? "MI"
                            : "Sem venda"}
                      </Button>
                    ),
                  )}
                </div>
                {!destinationsConfigured && (
                  <p className="mt-2 text-[11px] font-semibold text-amber-700">
                    Execute a migração incremental para habilitar MI e SV.
                  </p>
                )}
                {destination === "CONTRATO" && (
                  <div className="mt-3 rounded-lg border border-[#A9B7C2] bg-[#E7ECEF] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-[#173D6E]">
                          Contratos exibidos no calendário
                        </p>
                        <p className="text-[10px] font-semibold text-[#60778D]">
                          Contratos com embarque informado aparecem primeiro.
                          Desmarcar apenas oculta a linha; não apaga o
                          planejamento.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="text-[10px] font-black text-[#173D6E] hover:underline"
                          onClick={() => setAllContractsVisibility(true)}
                        >
                          Marcar todos
                        </button>
                        <span className="text-[#A9B7C2]">|</span>
                        <button
                          type="button"
                          className="text-[10px] font-black text-[#8F1239] hover:underline"
                          onClick={requestHideAllContracts}
                        >
                          Desmarcar todos
                        </button>
                      </div>
                    </div>
                    <label className="relative mt-2 block">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#71869A]" />
                      <Input
                        className="h-9 bg-white pl-8 text-xs"
                        value={contractSearch}
                        onChange={(event) =>
                          setContractSearch(event.target.value)
                        }
                        placeholder="Filtrar contrato, cliente ou embarque"
                      />
                    </label>
                    <div className="mt-2 grid max-h-44 gap-1 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
                      {groupContracts
                        .filter(
                          (contract) =>
                            !contractSearch.trim() ||
                            normalized(
                              `${contract.NROCONTRATO} ${contract.CLIENTE} ${contract.DTA_EMBARQUE || ""}`,
                            ).includes(normalized(contractSearch)),
                        )
                        .map((contract) => {
                          const saldo = Number(
                            contract.GRUPOS?.find(
                              (group) =>
                                normalized(group.SUBGRUPO_GER_REND) ===
                                normalized(cell.subgroup.SUBGRUPO_GER_REND),
                            )?.SALDO_A_PLANEJAR ??
                              contract.PRODUTOS.reduce(
                                (sum, product) =>
                                  sum + Number(product.SALDO_A_PLANEJAR || 0),
                                0,
                              ),
                          );
                          return (
                            <label
                              key={contract.SEQCONTRATO}
                              className={`flex cursor-pointer items-start gap-2 rounded border px-2 py-2 text-[11px] ${visibleContractIds.has(contract.SEQCONTRATO) ? "border-[#7B91A3] bg-white" : "border-transparent bg-[#D8E0E5] opacity-65"}`}
                            >
                              <input
                                type="checkbox"
                                className="mt-0.5 accent-[#173D6E]"
                                checked={visibleContractIds.has(
                                  contract.SEQCONTRATO,
                                )}
                                onChange={(event) =>
                                  requestContractVisibility(
                                    contract.SEQCONTRATO,
                                    event.target.checked,
                                  )
                                }
                              />
                              <span className="min-w-0">
                                <strong className="text-[#173D6E]">
                                  {contract.NROCONTRATO}
                                </strong>{" "}
                                ·{" "}
                                <span className="truncate">
                                  {contract.CLIENTE}
                                </span>
                                <span className="block font-bold text-[#0B4F7C]">
                                  Embarque:{" "}
                                  {contract.DTA_EMBARQUE
                                    ? displayDate(String(contract.DTA_EMBARQUE))
                                    : "sem data"}{" "}
                                  · saldo {kg.format(saldo)} kg
                                </span>
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}
                {preview && (
                  <div className="mt-3 rounded-lg border border-[#C8D6E2] bg-white p-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black text-[#173D6E]">
                          Prévia antes de gravar
                        </p>
                        <p className="text-[10px] font-semibold text-[#60778D]">
                          {preview.QUANTIDADE_CONTRATOS} contrato(s) ·{" "}
                          {preview.QUANTIDADE_PRODUTOS} produto(s) ·{" "}
                          {kg.format(preview.PESO_TOTAL)} kg
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        className="text-[10px] font-black text-red-700"
                      >
                        Descartar
                      </button>
                    </div>
                    <div className="mt-2 max-h-52 space-y-1 overflow-y-auto">
                      {preview.ITENS.map((item) => (
                        <div
                          key={`${item.SEQCONTRATO}-${item.SEQPRODUTO}`}
                          className="flex items-start justify-between gap-2 rounded border border-[#DCE5EC] p-2"
                        >
                          <div className="min-w-0 text-[10px]">
                            <p className="truncate font-black text-[#173D6E]">
                              {item.NROCONTRATO} · {item.SUBGRUPO_GER_REND}
                            </p>
                            <p className="truncate text-[#60778D]">
                              {item.SEQPRODUTO} · {item.DESCRICAO_PRODUTO}
                            </p>
                            <p className="font-bold">
                              {kg.format(item.PESO_PLANEJADO)} kg · saldo{" "}
                              {kg.format(item.SALDO_RESIDUAL)} kg
                            </p>
                          </div>
                          <button
                            type="button"
                            className="text-red-600"
                            title="Retirar da prévia"
                            onClick={() =>
                              setPreview({
                                ...preview,
                                ITENS: preview.ITENS.filter(
                                  (entry) => entry !== item,
                                ),
                                QUANTIDADE_PRODUTOS:
                                  preview.QUANTIDADE_PRODUTOS - 1,
                                PESO_TOTAL:
                                  preview.PESO_TOTAL - item.PESO_PLANEJADO,
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    {preview.RESIDUOS.length > 0 && (
                      <p className="mt-2 rounded bg-amber-50 p-2 text-[10px] font-bold text-amber-800">
                        {preview.RESIDUOS.length} saldo(s) ficaram residuais por
                        limite de capacidade, rendimento ou arredondamento
                        conservador.
                      </p>
                    )}
                    <Button
                      type="button"
                      className="mt-2 w-full bg-[#173D6E]"
                      disabled={saving || !preview.ITENS.length}
                      onClick={() => void confirmPreview()}
                    >
                      {saving ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="mr-2 h-4 w-4" />
                      )}
                      Confirmar toda a prévia
                    </Button>
                  </div>
                )}
                {destination === "CONTRATO" && (
                  <label className="mt-3 block">
                    <Label>Contrato</Label>
                    <select
                      className="mt-1.5 h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
                      value={contractId}
                      onChange={(event) => {
                        setContractId(event.target.value);
                        setProductId("");
                      }}
                    >
                      <option value="">Selecione o contrato filtrado...</option>
                      {filteredContracts.map((contract) => (
                        <option
                          key={contract.SEQCONTRATO}
                          value={contract.SEQCONTRATO}
                        >
                          {contract.NROCONTRATO} · {contract.CLIENTE} · saldo{" "}
                          {kg.format(
                            contract.GRUPOS?.find(
                              (group) =>
                                normalized(group.SUBGRUPO_GER_REND) ===
                                normalized(cell.subgroup.SUBGRUPO_GER_REND),
                            )?.SALDO_A_PLANEJAR ??
                              contract.PRODUTOS.reduce(
                                (sum, product) =>
                                  sum + Number(product.SALDO_A_PLANEJAR || 0),
                                0,
                              ),
                          )}{" "}
                          kg
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="mt-3 block">
                  <Label>
                    {destination === "CONTRATO"
                      ? "Produto de referência do rendimento"
                      : "Produto / SEQPRODUTO (opcional)"}
                  </Label>
                  <select
                    disabled={destination === "CONTRATO" && !contractId}
                    className="mt-1.5 h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
                    value={productId}
                    onChange={(event) => setProductId(event.target.value)}
                  >
                    <option value="">
                      {destination === "CONTRATO"
                        ? "Selecione o produto de referência..."
                        : `Usar rendimento médio de ${cell.subgroup.SUBGRUPO_GER_REND}`}
                    </option>
                    {catalogProducts.map((product) => (
                      <option
                        key={product.SEQPRODUTO}
                        value={product.SEQPRODUTO}
                      >
                        {product.SEQPRODUTO} ·{" "}
                        {"DESCRICAO" in product
                          ? product.DESCRICAO
                          : product.PRODUTO}
                        {"SALDO_A_PLANEJAR" in product
                          ? ` · saldo ${kg.format(Number(product.SALDO_A_PLANEJAR || 0))} kg`
                          : ""}
                      </option>
                    ))}
                  </select>
                  {selectedProduct && (
                    <span className="mt-1 block text-[11px] font-semibold text-[#60778D]">
                      Rendimento utilizado: {kg.format(yieldPct)}%. O sistema
                      distribuirá automaticamente até o saldo de{" "}
                      {kg.format(contractBalance)} kg.
                    </span>
                  )}
                </label>
                {destination === "CONTRATO" ? (
                  <div className="mt-3 rounded-lg border border-[#B7A4C4] bg-[#F0EAF4] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-[#4B255F]">
                          Distribuição automática pelo saldo
                        </p>
                        <p className="mt-1 text-[11px] font-semibold text-[#5B2C6F]">
                          Começa neste dia e continua nos próximos dias com
                          produção livre, sem ultrapassar o saldo do contrato.
                        </p>
                      </div>
                      <Sparkles className="h-5 w-5 text-[#5B2C6F]" />
                    </div>
                    {selectedProduct && (
                      <>
                        <div className="mt-3 space-y-1">
                          {automaticContractPlan.lines.map((line) => (
                            <div
                              key={line.key}
                              className="flex justify-between rounded bg-white px-2 py-1.5 text-[11px] font-bold"
                            >
                              <span>{line.label}</span>
                              <span>
                                {quantity.format(line.pieces)} pç ·{" "}
                                {kg.format(line.weight)} kg
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <MiniMetric
                            label="Peso atribuído"
                            value={`${kg.format(automaticContractPlan.totalWeight)} kg`}
                            tone="green"
                          />
                          <MiniMetric
                            label="Saldo não atendido"
                            value={`${kg.format(automaticContractPlan.remainingWeight)} kg`}
                            tone={
                              automaticContractPlan.remainingWeight > 0.01
                                ? "amber"
                                : "green"
                            }
                          />
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <label>
                        <Label>Quantidade (peças)</Label>
                        <Input
                          type="number"
                          min="0"
                          max={Math.max(0, remaining)}
                          value={pieces || ""}
                          onChange={(event) =>
                            setPieces(
                              Math.max(0, Number(event.target.value) || 0),
                            )
                          }
                          className="mt-1.5 h-11"
                        />
                      </label>
                      <label>
                        <Label>Peso previsto</Label>
                        <div className="mt-1.5 flex h-11 items-center justify-end rounded-md border bg-[#F4F7FA] px-3 text-sm font-black text-[#173D6E]">
                          {kg.format(projectedWeight)} kg
                        </div>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPieces(Math.max(0, Math.floor(remaining)))
                      }
                      className="mt-2 text-xs font-black text-[#1B58A0] hover:underline"
                    >
                      Utilizar todas as peças restantes
                    </button>
                    <details className="mt-3 rounded-lg border border-[#D6E1E9] bg-[#F8FAFC] p-3">
                      <summary className="cursor-pointer text-xs font-black text-[#49667F]">
                        Repetir direcionamento em outros dias
                      </summary>
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        {WEEK_DAYS.filter(({ key }) => key !== selectedDayKey).map(
                          ({ key, label }) => {
                            const availableDay = dayByKey(key);
                            return (
                              <label
                                key={key}
                                className={`flex items-center gap-2 rounded border px-2 py-2 text-xs font-bold ${Number(availableDay?.ANIMAIS_TOTAL || 0) > 0 ? "bg-white" : "bg-slate-100 text-slate-400"}`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={
                                    Number(availableDay?.ANIMAIS_TOTAL || 0) <=
                                    0
                                  }
                                  checked={repeatDays.has(key)}
                                  onChange={(event) =>
                                    setRepeatDays((current) => {
                                      const next = new Set(current);
                                      if (event.target.checked) next.add(key);
                                      else next.delete(key);
                                      return next;
                                    })
                                  }
                                />
                                {label}
                              </label>
                            );
                          },
                        )}
                      </div>
                    </details>
                  </>
                )}
                {destination !== "CONTRATO" && pieces > remaining && (
                  <p className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs font-bold text-red-700">
                    A quantidade ultrapassa a disponibilidade compartilhada
                    deste corte.
                  </p>
                )}
                {remaining > 0 && (
                  <p className="mt-3 rounded-md border border-blue-200 bg-blue-50 p-2 text-xs font-bold text-[#174A78]">
                    Ainda há produção livre neste dia. Depois de adicionar, o
                    painel continuará aberto para você selecionar outro
                    contrato.
                  </p>
                )}
                <Button
                  className="mt-5 h-11 w-full bg-[#173D6E] font-black"
                  disabled={
                    saving ||
                    (destination === "CONTRATO"
                      ? !selectedProduct ||
                        automaticContractPlan.totalPieces <= 0
                      : pieces <= 0 || pieces > remaining)
                  }
                  onClick={() => void confirm()}
                >
                  {saving ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="mr-2 h-4 w-4" />
                  )}
                  {destination === "CONTRATO"
                    ? "Adicionar contrato automaticamente"
                    : "Confirmar direcionamento"}
                </Button>
              </section>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <AlertDialog
        open={suggestionContractId !== null}
        onOpenChange={(next) => {
          if (!next) setSuggestionContractId(null);
        }}
      >
        <AlertDialogContent className="max-w-xl overflow-hidden border-0 p-0">
          <div className="bg-[#173D6E] p-5 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
                <Sparkles className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-100">
                  Sugestão automática
                </p>
                <AlertDialogTitle className="text-xl font-black text-white">
                  Planejar os outros produtos?
                </AlertDialogTitle>
              </div>
            </div>
          </div>
          <div className="p-5">
            <AlertDialogHeader>
              <AlertDialogDescription className="text-sm leading-6 text-[#526B82]">
                Você alterou o grupo{" "}
                <strong className="text-[#173D6E]">
                  {cell.subgroup.SUBGRUPO_GER_REND}
                </strong>{" "}
                do contrato{" "}
                <strong className="text-[#173D6E]">
                  {suggestionContract?.NROCONTRATO}
                </strong>
                . O sistema pode calcular os outros produtos do mesmo{" "}
                <strong>{macroLabel(cell.subgroup.MACRO).toLowerCase()}</strong>
                , respeitando saldo, rendimento e produção livre dos próximos
                dias.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="mt-4 rounded-lg border border-[#B7A4C4] bg-[#F0EAF4] p-3 text-xs font-bold text-[#5B2C6F]">
              Nada será gravado imediatamente. Primeiro será exibida uma prévia
              completa para sua conferência.
            </div>
            <AlertDialogFooter className="mt-5">
              <AlertDialogCancel
                className="h-10"
                onClick={() => setSuggestionContractId(null)}
              >
                Agora não
              </AlertDialogCancel>
              <AlertDialogAction
                className="h-10 bg-[#173D6E] hover:bg-[#102F53]"
                onClick={() =>
                  suggestionContractId &&
                  void generateOtherProducts(suggestionContractId)
                }
              >
                <Sparkles className="mr-2 h-4 w-4" />
                Gerar sugestão
              </AlertDialogAction>
            </AlertDialogFooter>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={pendingHideContractId !== null || pendingHideAll}
        onOpenChange={(next) => {
          if (!next) {
            setPendingHideContractId(null);
            setPendingHideAll(false);
          }
        }}
      >
        <AlertDialogContent className="max-w-lg overflow-hidden border-0 p-0">
          <div className="bg-[#8F1239] p-5 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-100">
                  Contrato com planejamento
                </p>
                <AlertDialogTitle className="text-xl font-black text-white">
                  {pendingHideAll
                    ? "Ocultar todos os contratos?"
                    : "Ocultar este contrato?"}
                </AlertDialogTitle>
              </div>
            </div>
          </div>
          <div className="p-5">
            <AlertDialogHeader>
              <AlertDialogDescription className="text-sm leading-6 text-[#526B82]">
                {pendingHideAll ? (
                  <>Alguns contratos selecionados possuem</>
                ) : (
                  <>
                    O contrato{" "}
                    <strong className="text-[#173D6E]">
                      {pendingHideContract?.NROCONTRATO}
                    </strong>{" "}
                    possui
                  </>
                )}{" "}
                quantidades planejadas para{" "}
                <strong className="text-[#173D6E]">
                  {cell.subgroup.SUBGRUPO_GER_REND}
                </strong>
                . {pendingHideAll ? "Eles serão" : "Ele será"} apenas
                ocultado da alocação semanal; nenhuma quantidade será apagada.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="mt-5">
              <AlertDialogCancel
                className="h-10"
                onClick={() => {
                  setPendingHideContractId(null);
                  setPendingHideAll(false);
                }}
              >
                Manter visíveis
              </AlertDialogCancel>
              <AlertDialogAction
                className="h-10 bg-[#8F1239] hover:bg-[#74102F]"
                onClick={() => {
                  if (pendingHideAll) setAllContractsVisibility(false);
                  else if (pendingHideContractId)
                    setContractVisibility(pendingHideContractId, false);
                  setPendingHideContractId(null);
                  setPendingHideAll(false);
                }}
              >
                {pendingHideAll ? "Ocultar todos" : "Ocultar contrato"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function WeeklyAllocationEditor({
  week,
  subgroup,
  activeDayKey,
  onActiveDayChange,
  contracts,
  configuredProducts,
  destinationReferenceIds,
  visibleContractIds,
  locked,
  onAdd,
  onUpdate,
  onDelete,
  onSuggestOthers,
}: {
  week: WeeklyPlanningWeek;
  subgroup: WeeklyPlanningSubgroup;
  activeDayKey: PieceKey;
  onActiveDayChange: (key: PieceKey) => void;
  contracts: WeeklyPlanningContract[];
  configuredProducts: WeeklyPlanningConfiguredProduct[];
  destinationReferenceIds: { MI: number; SV: number };
  visibleContractIds: Set<number>;
  locked: boolean;
  onAdd: Props["onAdd"];
  onUpdate: Props["onUpdate"];
  onDelete: Props["onDelete"];
  onSuggestOthers: (seqcontrato: number) => Promise<void>;
}) {
  const visibleContractKey = [...visibleContractIds]
    .sort((left, right) => left - right)
    .join(",");
  const allAllocations = week.ITENS.filter(
    (item) =>
      normalized(item.SUBGRUPO_GER_REND) ===
      normalized(subgroup.SUBGRUPO_GER_REND),
  );
  const contractAllocations = allAllocations.filter(
    (item) => destinationOf(item) === "CONTRATO",
  );
  const allocationMembersById = new Map<number, WeeklyPlanningItem[]>();
  const selectedContractRows = contracts
    .filter((contract) => {
      const belongsToGroup =
        contract.GRUPOS?.some(
          (group) =>
            normalized(group.SUBGRUPO_GER_REND) ===
            normalized(subgroup.SUBGRUPO_GER_REND),
        ) ||
        contract.PRODUTOS.some(
          (product) =>
            normalized(product.SUBGRUPO_GER_REND) ===
            normalized(subgroup.SUBGRUPO_GER_REND),
        );
      return belongsToGroup && visibleContractIds.has(contract.SEQCONTRATO);
    })
    .sort((left, right) => {
      const leftDate = left.DTA_EMBARQUE
        ? new Date(String(left.DTA_EMBARQUE).slice(0, 10)).getTime()
        : Number.POSITIVE_INFINITY;
      const rightDate = right.DTA_EMBARQUE
        ? new Date(String(right.DTA_EMBARQUE).slice(0, 10)).getTime()
        : Number.POSITIVE_INFINITY;
      return (
        leftDate - rightDate ||
        left.NROCONTRATO.localeCompare(right.NROCONTRATO, "pt-BR")
      );
    })
    .flatMap((contract) => {
      const existing = contractAllocations.filter(
        (item) => Number(item.SEQCONTRATO) === contract.SEQCONTRATO,
      );
      const group = contract.GRUPOS?.find(
        (entry) =>
          normalized(entry.SUBGRUPO_GER_REND) ===
          normalized(subgroup.SUBGRUPO_GER_REND),
      );
      const products = contract.PRODUTOS.filter(
        (product) =>
          normalized(product.SUBGRUPO_GER_REND) ===
          normalized(subgroup.SUBGRUPO_GER_REND),
      );
      const product =
        products.find((entry) => group?.SEQPRODUTOS.includes(entry.SEQPRODUTO)) ||
        products[0];
      if (!product) return [];
      if (existing.length) {
        const primary = existing[0];
        const totalLimit = existing.reduce(
          (sum, item) =>
            sum + Number(item.PESO_PLANEJADO || item.PESO_CONTRATO || 0),
          0,
        );
        const averageYield =
          totalLimit > 0
            ? existing.reduce(
                (sum, item) =>
                  sum +
                  Number(item.RENDIMENTO_PCT || 0) *
                    Number(item.PESO_PLANEJADO || item.PESO_CONTRATO || 0),
                0,
              ) / totalLimit
            : Number(
                group?.RENDIMENTO_EFETIVO_PCT ||
                  subgroup.RENDIMENTO_REFERENCIA_PCT ||
                  0,
              );
        const sumPieces = (key: PieceKey) =>
          existing.reduce((sum, item) => sum + Number(item[key] || 0), 0);
        const consolidated: WeeklyPlanningItem = {
          ...primary,
          SEQPRODUTO: product.SEQPRODUTO,
          DESCRICAO_PRODUTO: subgroup.SUBGRUPO_GER_REND,
          PESO_CONTRATO: totalLimit,
          PESO_PLANEJADO: totalLimit,
          RENDIMENTO_PCT: averageYield,
          PECAS_SEG: sumPieces("PECAS_SEG"),
          PECAS_TER: sumPieces("PECAS_TER"),
          PECAS_QUA: sumPieces("PECAS_QUA"),
          PECAS_QUI: sumPieces("PECAS_QUI"),
          PECAS_SEX: sumPieces("PECAS_SEX"),
          PECAS_SAB: sumPieces("PECAS_SAB"),
          PECAS_DOM: sumPieces("PECAS_DOM"),
          TOTAL_PECAS: existing.reduce(
            (sum, item) => sum + Number(item.TOTAL_PECAS || 0),
            0,
          ),
        };
        allocationMembersById.set(primary.ID_ITEM, existing);
        return [consolidated];
      }
      const balance = Number(
        group?.SALDO_A_PLANEJAR ??
          products.reduce(
            (sum, entry) => sum + Number(entry.SALDO_A_PLANEJAR || 0),
            0,
          ),
      );
      const virtualRow: WeeklyPlanningItem = {
        ID_ITEM: -contract.SEQCONTRATO,
        ID_SEMANA: week.ID_SEMANA,
        DESTINO_TIPO: "CONTRATO",
        ORIGEM: "MANUAL",
        SEQCONTRATO: contract.SEQCONTRATO,
        NROCONTRATO: contract.NROCONTRATO,
        CLIENTE: contract.CLIENTE,
        SEQPRODUTO: product.SEQPRODUTO,
        DESCRICAO_PRODUTO: product.DESCRICAO,
        SUBGRUPO_GER_REND: subgroup.SUBGRUPO_GER_REND,
        MACRO: product.MACRO || subgroup.MACRO,
        PESO_CONTRATO: balance,
        PESO_PLANEJADO: balance,
        RENDIMENTO_PCT: Number(
          group?.RENDIMENTO_EFETIVO_PCT ||
            product.RENDIMENTO_PCT ||
            subgroup.RENDIMENTO_REFERENCIA_PCT ||
            0,
        ),
        PECAS_SEG: 0,
        PECAS_TER: 0,
        PECAS_QUA: 0,
        PECAS_QUI: 0,
        PECAS_SEX: 0,
        PECAS_SAB: 0,
        PECAS_DOM: 0,
        PESO_SEG: 0,
        PESO_TER: 0,
        PESO_QUA: 0,
        PESO_QUI: 0,
        PESO_SEX: 0,
        PESO_SAB: 0,
        PESO_DOM: 0,
        TOTAL_PECAS: 0,
        PESO_PROJETADO: 0,
        DIAS_UTEIS: 0,
        PECAS_DISPONIVEIS_SEMANA: 0,
        PESO_POTENCIAL_SEMANA: 0,
        SALDO_APOS_PLANEJAMENTO: balance,
        VERSAO: 0,
      };
      return [virtualRow];
    });
  const destinationRows = (["MI", "SV"] as const).map((type) => {
    const existing = allAllocations.filter(
      (item) => destinationOf(item) === type,
    );
    const referenceId = destinationReferenceIds[type];
    const reference = configuredProducts.find(
      (product) => product.SEQPRODUTO === referenceId,
    );
    const primary = existing[0];
    const sumPieces = (key: PieceKey) =>
      existing.reduce((sum, item) => sum + Number(item[key] || 0), 0);
    const row: WeeklyPlanningItem = {
      ...(primary || {}),
      ID_ITEM: primary?.ID_ITEM ?? (type === "MI" ? -910000001 : -910000002),
      ID_SEMANA: week.ID_SEMANA,
      DESTINO_TIPO: type,
      ORIGEM: primary?.ORIGEM || "MANUAL",
      SEQCONTRATO: null,
      NROCONTRATO: type === "MI" ? "MI" : "SV",
      CLIENTE: type === "MI" ? "Mercado Interno" : "Produzir sem venda",
      SEQPRODUTO: reference?.SEQPRODUTO || primary?.SEQPRODUTO || 0,
      DESCRICAO_PRODUTO:
        reference?.PRODUTO ||
        primary?.DESCRICAO_PRODUTO ||
        subgroup.SUBGRUPO_GER_REND,
      SUBGRUPO_GER_REND: subgroup.SUBGRUPO_GER_REND,
      MACRO: reference?.MACRO || primary?.MACRO || subgroup.MACRO,
      PESO_CONTRATO: 0,
      PESO_PLANEJADO: Number(primary?.PESO_PLANEJADO || 0),
      RENDIMENTO_PCT: Number(
        reference?.RENDIMENTO_PCT ||
          primary?.RENDIMENTO_PCT ||
          subgroup.RENDIMENTO_REFERENCIA_PCT ||
          0,
      ),
      PECAS_SEG: sumPieces("PECAS_SEG"),
      PECAS_TER: sumPieces("PECAS_TER"),
      PECAS_QUA: sumPieces("PECAS_QUA"),
      PECAS_QUI: sumPieces("PECAS_QUI"),
      PECAS_SEX: sumPieces("PECAS_SEX"),
      PECAS_SAB: sumPieces("PECAS_SAB"),
      PECAS_DOM: sumPieces("PECAS_DOM"),
      PESO_SEG: 0,
      PESO_TER: 0,
      PESO_QUA: 0,
      PESO_QUI: 0,
      PESO_SEX: 0,
      PESO_SAB: 0,
      PESO_DOM: 0,
      TOTAL_PECAS: existing.reduce(
        (sum, item) => sum + Number(item.TOTAL_PECAS || 0),
        0,
      ),
      PESO_PROJETADO: existing.reduce(
        (sum, item) => sum + Number(item.PESO_PROJETADO || 0),
        0,
      ),
      DIAS_UTEIS: primary?.DIAS_UTEIS || 0,
      PECAS_DISPONIVEIS_SEMANA: primary?.PECAS_DISPONIVEIS_SEMANA || 0,
      PESO_POTENCIAL_SEMANA: primary?.PESO_POTENCIAL_SEMANA || 0,
      SALDO_APOS_PLANEJAMENTO: 0,
      OBSERVACAO: primary?.OBSERVACAO || "",
      VERSAO: primary?.VERSAO || 0,
    };
    if (primary) allocationMembersById.set(primary.ID_ITEM, existing);
    return row;
  });
  const allocations = [
    ...selectedContractRows,
    ...destinationRows,
  ];
  const [drafts, setDrafts] = useState<Record<number, DistributionPayload>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [editUnit, setEditUnit] = useState<"PECAS" | "PESO">("PECAS");
  const [clearDayKey, setClearDayKey] = useState<PieceKey | null>(null);
  const [basisDayKey, setBasisDayKey] = useState<PieceKey | null>(null);
  const [detailItem, setDetailItem] = useState<WeeklyPlanningItem | null>(null);
  const [limitAlert, setLimitAlert] = useState<{
    item: WeeklyPlanningItem;
    key: PieceKey;
    suggestedDistribution: DistributionPayload;
    suggestedPieces: number;
    suggestedWeight: number;
    remainingWeight: number;
    informedWeight: number;
    originalPieces: number;
  } | null>(null);
  useEffect(() => {
    setDrafts(
      Object.fromEntries(
        allocations.map((item) => [item.ID_ITEM, itemDistribution(item)]),
      ),
    );
  }, [
    week.ITENS,
    subgroup.SUBGRUPO_GER_REND,
    visibleContractKey,
    contracts,
    destinationReferenceIds.MI,
    destinationReferenceIds.SV,
  ]);
  const dayForKey = (key: PieceKey) => {
    const definition = WEEK_DAYS.find((entry) => entry.key === key);
    return definition
      ? week.DIAS_PRODUCAO.find(
          (entry) => weekday(String(entry.DATA)) === definition.weekday,
        )
      : undefined;
  };
  const distributionFor = (item: WeeklyPlanningItem) =>
    drafts[item.ID_ITEM] || itemDistribution(item);
  const usedOnDay = (key: PieceKey) =>
    allocations.reduce(
      (sum, item) => sum + Number(distributionFor(item)[key] || 0),
      0,
    );
  const availableOnDay = (key: PieceKey) =>
    Number(dayForKey(key)?.PECAS_DISPONIVEIS || 0);
  const isOver = (key: PieceKey) =>
    usedOnDay(key) > availableOnDay(key) + 0.001;
  const itemWeight = (
    item: WeeklyPlanningItem,
    distribution = distributionFor(item),
  ) =>
    WEEK_DAYS.reduce(
      (sum, { key }) =>
        sum +
        Number(distribution[key] || 0) *
          planningWeightPerPiece(
            dayForKey(key),
            Number(item.RENDIMENTO_PCT || 0),
            item.MACRO,
          ),
      0,
    );
  const itemLimit = (item: WeeklyPlanningItem) =>
    Number(item.PESO_PLANEJADO || item.PESO_CONTRATO || 0);
  const exceedsContract = (item: WeeklyPlanningItem) =>
    destinationOf(item) === "CONTRATO" &&
    itemLimit(item) > 0 &&
    itemWeight(item) > itemLimit(item) + 0.01;
  const automaticDistributionFor = (
    item: WeeklyPlanningItem,
    startKey: PieceKey,
  ) => {
    const distribution: DistributionPayload = {
      ...emptyDistribution(),
      observacao: item.OBSERVACAO || "",
      versao: item.VERSAO,
    };
    const lines: Array<{ key: PieceKey; pieces: number; weight: number }> = [];
    let remainingWeight = itemLimit(item);
    const startIndex = Math.max(
      0,
      WEEK_DAYS.findIndex((day) => day.key === startKey),
    );
    for (let index = startIndex; index < WEEK_DAYS.length; index += 1) {
      const definition = WEEK_DAYS[index];
      const productionDay = dayForKey(definition.key);
      const weightPerPiece = planningWeightPerPiece(
        productionDay,
        Number(item.RENDIMENTO_PCT || 0),
        item.MACRO,
      );
      const usedByOthers = allocations
        .filter((allocation) => allocation.ID_ITEM !== item.ID_ITEM)
        .reduce(
          (sum, allocation) =>
            sum + Number(distributionFor(allocation)[definition.key] || 0),
          0,
        );
      const freePieces = Math.max(
        0,
        Math.floor(availableOnDay(definition.key) - usedByOthers),
      );
      const allowedByBalance =
        weightPerPiece > 0
          ? Math.floor((remainingWeight + 0.000001) / weightPerPiece)
          : 0;
      const piecesToUse = Math.min(freePieces, allowedByBalance);
      if (piecesToUse <= 0) continue;
      const weight = piecesToUse * weightPerPiece;
      distribution[definition.key] = piecesToUse;
      lines.push({ key: definition.key, pieces: piecesToUse, weight });
      remainingWeight = Math.max(0, remainingWeight - weight);
      if (remainingWeight <= 0.01) break;
    }
    return {
      distribution,
      lines,
      totalPieces: lines.reduce((sum, line) => sum + line.pieces, 0),
      totalWeight: lines.reduce((sum, line) => sum + line.weight, 0),
      remainingWeight,
    };
  };
  const persistDistribution = async (
    item: WeeklyPlanningItem,
    distribution: DistributionPayload,
  ) => {
    if (item.ID_ITEM < 0) {
      const destinationType = destinationOf(item);
      await onAdd(
        destinationType,
        destinationType === "CONTRATO" ? Number(item.SEQCONTRATO) : null,
        item.SEQPRODUTO > 0 ? item.SEQPRODUTO : null,
        destinationType === "CONTRATO"
          ? itemLimit(item)
          : itemWeight(item, distribution),
        distribution,
        subgroup.SUBGRUPO_GER_REND,
      );
      return;
    }
    const members = allocationMembersById.get(item.ID_ITEM) || [item];
    for (const duplicate of members.slice(1)) {
      await onUpdate(duplicate, {
        ...emptyDistribution(),
        observacao: duplicate.OBSERVACAO || "",
        versao: duplicate.VERSAO,
      });
    }
    await onUpdate(members[0], {
      ...distribution,
      versao: members[0].VERSAO,
    });
  };
  const autoFill = async (
    item: WeeklyPlanningItem,
    startKey: PieceKey = activeDayKey,
  ) => {
    const suggestion = automaticDistributionFor(item, startKey);
    setDrafts((current) => ({
      ...current,
      [item.ID_ITEM]: suggestion.distribution,
    }));
    setSavingId(item.ID_ITEM);
    try {
      await persistDistribution(item, suggestion.distribution);
      if (destinationOf(item) === "CONTRATO" && item.SEQCONTRATO)
        await onSuggestOthers(Number(item.SEQCONTRATO));
      if (suggestion.remainingWeight > 0.01)
        toast.info(
          `A semana não possui capacidade para ${kg.format(suggestion.remainingWeight)} kg do saldo deste contrato.`,
        );
    } finally {
      setSavingId(null);
    }
  };
  const fillAvailableDestinationDay = async (
    item: WeeklyPlanningItem,
    key: PieceKey = activeDayKey,
  ) => {
    const currentDistribution = distributionFor(item);
    const ownPieces = Number(currentDistribution[key] || 0);
    const usedByOtherRows = Math.max(0, usedOnDay(key) - ownPieces);
    const availableForRow = Math.max(
      0,
      Math.floor(availableOnDay(key) - usedByOtherRows),
    );
    if (availableForRow <= 0) {
      toast.info(
        `Não há produção livre em ${WEEK_DAYS.find((day) => day.key === key)?.label || "este dia"}.`,
      );
      return;
    }
    const distribution = {
      ...currentDistribution,
      [key]: availableForRow,
    };
    setDrafts((current) => ({
      ...current,
      [item.ID_ITEM]: distribution,
    }));
    setSavingId(item.ID_ITEM);
    try {
      await persistDistribution(item, distribution);
      toast.success(
        `${destinationLabel(item)} recebeu ${quantity.format(availableForRow)} peça(s) livres em ${WEEK_DAYS.find((day) => day.key === key)?.label}.`,
      );
    } finally {
      setSavingId(null);
    }
  };
  const save = async (item: WeeklyPlanningItem) => {
    if (exceedsContract(item)) return;
    setSavingId(item.ID_ITEM);
    try {
      await persistDistribution(item, distributionFor(item));
      if (destinationOf(item) === "CONTRATO" && item.SEQCONTRATO)
        await onSuggestOthers(Number(item.SEQCONTRATO));
    } finally {
      setSavingId(null);
    }
  };
  const setPieces = (item: WeeklyPlanningItem, key: PieceKey, value: number) =>
    setDrafts((current) => ({
      ...current,
      [item.ID_ITEM]: {
        ...distributionFor(item),
        [key]: Math.max(0, Math.floor(value || 0)),
      },
    }));
  const setCellValue = (
    item: WeeklyPlanningItem,
    key: PieceKey,
    value: number,
  ) => {
    const weightPerPiece = planningWeightPerPiece(
      dayForKey(key),
      Number(item.RENDIMENTO_PCT || 0),
      item.MACRO,
    );
    setPieces(
      item,
      key,
      editUnit === "PECAS"
        ? value
        : weightPerPiece > 0
          ? value / weightPerPiece
          : 0,
    );
  };
  const validateContractLimit = (item: WeeklyPlanningItem, key: PieceKey) => {
    if (!exceedsContract(item)) return;
    const suggestion = automaticDistributionFor(item, key);
    setLimitAlert({
      item,
      key,
      suggestedDistribution: suggestion.distribution,
      suggestedPieces: suggestion.totalPieces,
      suggestedWeight: suggestion.totalWeight,
      remainingWeight: suggestion.remainingWeight,
      informedWeight: itemWeight(item),
      originalPieces: Number(item[key] || 0),
    });
  };
  const clear = async (item: WeeklyPlanningItem) => {
    const distribution = {
      ...emptyDistribution(),
      observacao: item.OBSERVACAO || "",
      versao: item.VERSAO,
    };
    setDrafts((current) => ({ ...current, [item.ID_ITEM]: distribution }));
    if (item.ID_ITEM < 0) return;
    setSavingId(item.ID_ITEM);
    try {
      await persistDistribution(item, distribution);
    } finally {
      setSavingId(null);
    }
  };
  const handleCellBlur = (item: WeeklyPlanningItem, key: PieceKey) => {
    if (exceedsContract(item)) validateContractLimit(item, key);
    else if (
      WEEK_DAYS.some(
        (day) =>
          Number(distributionFor(item)[day.key] || 0) !==
          Number(item[day.key] || 0),
      )
    )
      void save(item);
  };
  const applyLimitSuggestion = async () => {
    if (!limitAlert) return;
    const current = limitAlert;
    setDrafts((draft) => ({
      ...draft,
      [current.item.ID_ITEM]: current.suggestedDistribution,
    }));
    setLimitAlert(null);
    setSavingId(current.item.ID_ITEM);
    try {
      await persistDistribution(current.item, current.suggestedDistribution);
      if (current.item.SEQCONTRATO)
        await onSuggestOthers(Number(current.item.SEQCONTRATO));
    } finally {
      setSavingId(null);
    }
  };
  const clearDay = async (key: PieceKey) => {
    setClearDayKey(null);
    setSavingId(-1);
    try {
      for (const item of allocations.filter((entry) => entry.ID_ITEM >= 0)) {
        const distribution = { ...distributionFor(item), [key]: 0 };
        setDrafts((current) => ({ ...current, [item.ID_ITEM]: distribution }));
        await persistDistribution(item, distribution);
      }
    } finally {
      setSavingId(null);
    }
  };
  const contractFor = (item: WeeklyPlanningItem) =>
    contracts.find(
      (contract) => contract.SEQCONTRATO === Number(item.SEQCONTRATO || 0),
    );
  const detailContract = detailItem ? contractFor(detailItem) : null;
  const basisDay = basisDayKey ? dayForKey(basisDayKey) : undefined;
  const basisDefinition = basisDayKey
    ? WEEK_DAYS.find((day) => day.key === basisDayKey)
    : undefined;
  const basisUsedPieces = basisDayKey ? usedOnDay(basisDayKey) : 0;
  const basisAvailablePieces = basisDayKey ? availableOnDay(basisDayKey) : 0;
  const basisWeightPerPiece = basisDay
    ? planningWeightPerPiece(
        basisDay,
        Number(subgroup.RENDIMENTO_REFERENCIA_PCT || 0),
        subgroup.MACRO,
      )
    : 0;
  const detailGroupBalance =
    detailContract?.GRUPOS?.find(
      (group) =>
        normalized(group.SUBGRUPO_GER_REND) ===
        normalized(subgroup.SUBGRUPO_GER_REND),
    )?.SALDO_A_PLANEJAR ??
    detailContract?.PRODUTOS.filter(
      (product) =>
        normalized(product.SUBGRUPO_GER_REND) ===
        normalized(subgroup.SUBGRUPO_GER_REND),
    ).reduce(
      (sum, product) => sum + Number(product.SALDO_A_PLANEJAR || 0),
      0,
    ) ??
    0;
  return (
    <>
      <section>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-[#173D6E]">
              Alocação semanal — {subgroup.SUBGRUPO_GER_REND}
            </h3>
            <p className="text-[11px] font-semibold text-[#60778D]">
              Edite as peças diretamente nos dias. Se ultrapassar o saldo do
              contrato, o sistema ficará vermelho e sugerirá o valor permitido.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#EAF1F7] px-3 py-1 text-[10px] font-black text-[#174A78]">
              {allocations.length} direcionamento(s)
            </span>
            <div className="flex h-9 overflow-hidden rounded-md border border-[#BFCFDC]">
              <button
                type="button"
                onClick={() => setEditUnit("PECAS")}
                className={`px-4 text-xs font-black ${editUnit === "PECAS" ? "bg-[#174A78] text-white" : "bg-white text-[#49667F]"}`}
              >
                Peças
              </button>
              <button
                type="button"
                onClick={() => setEditUnit("PESO")}
                className={`px-4 text-xs font-black ${editUnit === "PESO" ? "bg-[#174A78] text-white" : "bg-white text-[#49667F]"}`}
              >
                Peso (kg)
              </button>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto rounded-lg border border-[#C6D5E1]">
          <table className="min-w-[1020px] w-full text-xs">
            <thead className="bg-[#EAF1F7] text-[#173D6E]">
              <tr>
                <th className="sticky left-0 z-10 min-w-[260px] bg-[#EAF1F7] p-3 text-left">
                  Contrato / saldo do item
                </th>
                {WEEK_DAYS.map(({ key, label }) => {
                  const productionDay = dayForKey(key);
                  return (
                    <th
                      key={key}
                      className={`min-w-[100px] border-l p-2 text-center ${key === activeDayKey ? "bg-[#D8E2E8]" : ""}`}
                    >
                      <button
                        type="button"
                        disabled={locked || usedOnDay(key) <= 0}
                        onClick={() => setClearDayKey(key)}
                        className="mx-auto mb-1 flex h-6 w-6 items-center justify-center rounded text-[#8F1239] hover:bg-[#F3D9E0] disabled:cursor-default disabled:opacity-25"
                        title={`Limpar todos os itens de ${label}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onActiveDayChange(key)}
                        className="w-full rounded px-1 py-0.5 hover:bg-white/70"
                        title={`Selecionar ${label} para editar e preencher`}
                      >
                        <span className="block font-black">{label}</span>
                        <span className="text-[9px] font-bold text-[#60778D]">
                          {dayLabel(productionDay)}
                        </span>
                        {key === activeDayKey && (
                          <span className="mt-0.5 block text-[8px] font-black uppercase text-[#8F1239]">
                            Dia selecionado
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onActiveDayChange(key);
                          setBasisDayKey(key);
                        }}
                        className="mt-1 text-[8px] font-black uppercase text-[#5B2C6F] hover:underline"
                      >
                        Ver dados
                      </button>
                    </th>
                  );
                })}
                <th className="min-w-[125px] border-l p-2 text-right">
                  Total / limite
                </th>
                <th className="min-w-[115px] border-l p-2 text-center">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {allocations.map((item) => {
                const distribution = distributionFor(item);
                const totalPieces = WEEK_DAYS.reduce(
                  (sum, { key }) => sum + Number(distribution[key] || 0),
                  0,
                );
                const totalWeight = itemWeight(item, distribution);
                const dirty = WEEK_DAYS.some(
                  ({ key }) =>
                    Number(distribution[key] || 0) !== Number(item[key] || 0),
                );
                const contractOver = exceedsContract(item);
                return (
                  <tr
                    key={item.ID_ITEM}
                    className={`border-t ${contractOver ? "bg-[#FCE8EC] ring-1 ring-inset ring-[#B4234D]" : "bg-white"}`}
                  >
                    <td
                      className={`sticky left-0 z-[5] p-3 ${contractOver ? "bg-[#FCE8EC]" : "bg-white"}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              destinationOf(item) === "CONTRATO" &&
                              setDetailItem(item)
                            }
                            className={`text-left font-black hover:underline ${contractOver ? "text-red-800" : "text-[#173D6E]"}`}
                          >
                            {destinationLabel(item)}{" "}
                            {destinationOf(item) === "CONTRATO" ? (
                              <span className="ml-1 text-[#0B4F7C]">
                                · saldo {kg.format(itemLimit(item))} kg
                              </span>
                            ) : (
                              <span className="ml-1 text-[#5B2C6F]">
                                · ref. {item.SEQPRODUTO || "não configurada"} · {kg.format(Number(item.RENDIMENTO_PCT || 0))}%
                              </span>
                            )}
                          </button>
                          <p className="mt-0.5 max-w-[190px] truncate text-[10px] font-semibold text-[#60778D]">
                            {item.CLIENTE || ""}
                          </p>
                          {destinationOf(item) === "CONTRATO" ? (
                            <p className="mt-1 text-[10px] font-black text-[#0B4F7C]">
                              Embarque:{" "}
                              {contractFor(item)?.DTA_EMBARQUE
                                ? displayDate(
                                    String(contractFor(item)?.DTA_EMBARQUE),
                                  )
                                : "sem data"}
                            </p>
                          ) : (
                            <p className="mt-1 max-w-[205px] truncate text-[10px] font-black text-[#5B2C6F]">
                              {item.SEQPRODUTO || "—"} · {item.DESCRICAO_PRODUTO}
                            </p>
                          )}
                          {item.ID_ITEM < 0 && (
                            <p className="mt-1 inline-flex rounded-full bg-[#E9E1EE] px-2 py-0.5 text-[9px] font-black text-[#5B2C6F]">
                              {destinationOf(item) === "CONTRATO"
                                ? "Selecionado · aguardando planejamento"
                                : "Linha padrão · aguardando peças"}
                            </p>
                          )}
                          {contractOver && (
                            <p className="mt-1 text-[9px] font-black text-red-700">
                              Acima do saldo do contrato
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className={`h-8 w-8 shrink-0 text-white ${destinationOf(item) === "CONTRATO" ? "border-[#244B70] bg-[#173D6E] hover:bg-[#102F53] hover:text-white" : "border-[#5B2C6F] bg-[#5B2C6F] hover:bg-[#472255] hover:text-white"}`}
                          disabled={
                            locked ||
                            savingId === item.ID_ITEM ||
                            (destinationOf(item) === "CONTRATO"
                              ? itemLimit(item) <= 0
                              : availableOnDay(activeDayKey) <= 0)
                          }
                          onClick={() =>
                            destinationOf(item) === "CONTRATO"
                              ? void autoFill(item)
                              : void fillAvailableDestinationDay(item)
                          }
                          title={
                            destinationOf(item) === "CONTRATO"
                              ? "Preencher pelo saldo e disponibilidade a partir do dia selecionado"
                              : `Preencher ${destinationLabel(item)} com toda a produção ainda livre no dia selecionado`
                          }
                        >
                          {savingId === item.ID_ITEM ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Sparkles className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </td>
                    {WEEK_DAYS.map(({ key }) => {
                      const productionDay = dayForKey(key);
                      const value = Number(distribution[key] || 0);
                      const weight =
                        value *
                        planningWeightPerPiece(
                          productionDay,
                          Number(item.RENDIMENTO_PCT || 0),
                          item.MACRO,
                        );
                      const displayValue =
                        editUnit === "PECAS" ? value : weight;
                      return (
                        <td
                          key={key}
                          className={`border-l p-1.5 align-top ${key === activeDayKey ? "bg-[#EDF1F3]" : ""}`}
                        >
                          <Input
                            aria-label={`${destinationLabel(item)} ${key}`}
                            type="number"
                            min="0"
                            step={editUnit === "PECAS" ? "1" : "0.1"}
                            disabled={
                              locked ||
                              Number(productionDay?.ANIMAIS_TOTAL || 0) <= 0
                            }
                            value={displayValue || ""}
                            onChange={(event) =>
                              setCellValue(
                                item,
                                key,
                                Number(event.target.value) || 0,
                              )
                            }
                            onBlur={() => handleCellBlur(item, key)}
                            className={`h-8 text-center text-xs font-black ${isOver(key) || contractOver ? "border-red-400 bg-red-50 text-red-700" : ""}`}
                          />
                          <p className="mt-1 text-center text-[9px] font-bold text-[#60778D]">
                            {editUnit === "PECAS"
                              ? `${kg.format(weight)} kg`
                              : `${quantity.format(value)} pç`}
                          </p>
                        </td>
                      );
                    })}
                    <td
                      className={`border-l p-2 text-right ${contractOver ? "text-red-800" : ""}`}
                    >
                      <p className="font-black">
                        {quantity.format(totalPieces)} pç
                      </p>
                      <p className="mt-1 text-[10px] font-bold">
                        {destinationOf(item) === "CONTRATO"
                          ? `${kg.format(totalWeight)} / ${kg.format(itemLimit(item))} kg`
                          : `${kg.format(totalWeight)} kg projetados`}
                      </p>
                    </td>
                    <td className="border-l p-2">
                      <div className="flex items-center justify-center gap-1">
                        <span
                          className="flex h-8 min-w-8 items-center justify-center rounded-md bg-[#D8E2E8] text-[#173D6E]"
                          title="As alterações são salvas automaticamente"
                        >
                          {savingId === item.ID_ITEM ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : item.ID_ITEM < 0 ? (
                            <span className="text-[9px] font-black">NOVO</span>
                          ) : dirty ? (
                            <span className="text-[9px] font-black">...</span>
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </span>
                        {item.ID_ITEM >= 0 && (
                          <>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 border-[#8F1239]/30 text-[#8F1239]"
                              disabled={locked || savingId === item.ID_ITEM}
                              onClick={() => void clear(item)}
                              title="Zerar e salvar a linha"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 px-2 text-[9px] font-black text-red-700"
                              disabled={locked}
                              onClick={() => void onDelete(item.ID_ITEM, false)}
                            >
                              Excluir
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!allocations.length && (
                <tr>
                  <td
                    colSpan={10}
                    className="p-8 text-center font-semibold text-[#71869A]"
                  >
                    Nenhum contrato direcionado para este corte. Use o painel
                    abaixo para adicionar o primeiro.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="border-t-2 border-[#B7C9D8] bg-[#F4F7FA]">
              <tr>
                <td className="sticky left-0 bg-[#F4F7FA] p-3 font-black text-[#173D6E]">
                  Produção / livre
                </td>
                {WEEK_DAYS.map(({ key }) => {
                  const available = availableOnDay(key);
                  const used = usedOnDay(key);
                  const free = available - used;
                  return (
                    <td
                      key={key}
                      onClick={() => {
                        onActiveDayChange(key);
                        setBasisDayKey(key);
                      }}
                      title="Ver composição da produção disponível"
                      className={`cursor-pointer border-l p-2 text-center transition hover:ring-2 hover:ring-inset hover:ring-[#5B2C6F] ${isOver(key) ? "bg-[#F3D9E0] text-[#8F1239]" : free > 0 ? "bg-[#E9E1EE] text-[#5B2C6F]" : "bg-[#D8E2E8] text-[#173D6E]"}`}
                    >
                      <p className="font-black">
                        {quantity.format(used)} / {quantity.format(available)}
                      </p>
                      <p className="mt-0.5 text-[9px] font-bold">
                        {free >= 0
                          ? `${quantity.format(free)} livres`
                          : `${quantity.format(Math.abs(free))} acima`}
                      </p>
                    </td>
                  );
                })}
                <td
                  colSpan={2}
                  className="border-l p-2 text-center text-[10px] font-bold text-[#60778D]"
                >
                  O total de cada dia nunca pode superar a produção disponível.
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="mt-3 grid gap-2 text-[10px] font-bold text-[#49667F] md:grid-cols-3">
          <div className="rounded-lg border-l-4 border-[#173D6E] bg-[#E7ECEF] px-3 py-2">
            Embarques mais próximos aparecem primeiro na seleção de contratos.
          </div>
          <div className="rounded-lg border-l-4 border-[#5B2C6F] bg-[#F0EAF4] px-3 py-2">
            Clique no número do contrato para conferir todos os itens e saldos.
          </div>
          <div className="rounded-lg border-l-4 border-[#8F1239] bg-[#F3E5E9] px-3 py-2">
            Clique em Produção / livre para auditar escala, simulação e peso usados.
          </div>
        </div>
      </section>
      <AlertDialog
        open={limitAlert !== null}
        onOpenChange={(next) => {
          if (!next) setLimitAlert(null);
        }}
      >
        <AlertDialogContent className="max-w-xl overflow-hidden border-0 p-0">
          <div className="bg-red-700 p-5 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
                <AlertTriangle className="h-6 w-6" />
              </span>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-red-100">
                  Limite do contrato
                </p>
                <AlertDialogTitle className="text-xl font-black text-white">
                  Quantidade acima do saldo
                </AlertDialogTitle>
              </div>
            </div>
          </div>
          {limitAlert && (
            <div className="p-5">
              <AlertDialogHeader>
                <AlertDialogDescription className="text-sm leading-6 text-[#526B82]">
                  O contrato{" "}
                  <strong className="text-[#173D6E]">
                    {destinationLabel(limitAlert.item)}
                  </strong>{" "}
                  não possui saldo suficiente para a quantidade informada no
                  grupo{" "}
                  <strong className="text-[#173D6E]">
                    {subgroup.SUBGRUPO_GER_REND}
                  </strong>
                  .
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="text-[9px] font-black uppercase text-red-700">
                    Peso informado
                  </p>
                  <p className="mt-1 text-lg font-black text-red-800">
                    {kg.format(limitAlert.informedWeight)} kg
                  </p>
                </div>
                <div className="rounded-lg border border-[#C8D6E2] bg-[#F4F7FA] p-3">
                  <p className="text-[9px] font-black uppercase text-[#60778D]">
                    Saldo permitido
                  </p>
                  <p className="mt-1 text-lg font-black text-[#173D6E]">
                    {kg.format(itemLimit(limitAlert.item))} kg
                  </p>
                </div>
              </div>
              <div className="mt-3 rounded-lg border border-[#B7A4C4] bg-[#F0EAF4] p-4">
                <p className="text-[10px] font-black uppercase text-[#5B2C6F]">
                  Redistribuição sugerida a partir de{" "}
                  {WEEK_DAYS.find((day) => day.key === limitAlert.key)?.label}
                </p>
                <p className="mt-1 text-xl font-black text-[#4B255F]">
                  {quantity.format(limitAlert.suggestedPieces)} peças
                </p>
                <p className="text-xs font-bold text-[#5B2C6F]">
                  {kg.format(limitAlert.suggestedWeight)} kg distribuídos
                  automaticamente nos dias disponíveis.
                </p>
                {limitAlert.remainingWeight > 0.01 && (
                  <p className="mt-2 text-xs font-black text-[#8F1239]">
                    Ainda faltarão {kg.format(limitAlert.remainingWeight)} kg
                    por falta de capacidade nesta semana.
                  </p>
                )}
              </div>
              <AlertDialogFooter className="mt-5">
                <AlertDialogCancel
                  className="h-10"
                  onClick={() => {
                    setPieces(
                      limitAlert.item,
                      limitAlert.key,
                      limitAlert.originalPieces,
                    );
                    setLimitAlert(null);
                  }}
                >
                  Desfazer alteração
                </AlertDialogCancel>
                <AlertDialogAction
                  className="h-10 bg-[#5B2C6F] hover:bg-[#4B255F]"
                  onClick={() => void applyLimitSuggestion()}
                >
                  <Check className="mr-2 h-4 w-4" />
                  Redistribuir automaticamente
                </AlertDialogAction>
              </AlertDialogFooter>
            </div>
          )}
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={clearDayKey !== null}
        onOpenChange={(next) => {
          if (!next) setClearDayKey(null);
        }}
      >
        <AlertDialogContent className="max-w-lg overflow-hidden border-0 p-0">
          <div className="bg-[#8F1239] p-5 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
                <Trash2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-100">
                  Limpeza do dia
                </p>
                <AlertDialogTitle className="text-xl font-black text-white">
                  Limpar todas as alocações?
                </AlertDialogTitle>
              </div>
            </div>
          </div>
          <div className="p-5">
            <AlertDialogHeader>
              <AlertDialogDescription className="text-sm leading-6 text-[#526B82]">
                Todos os contratos de{" "}
                <strong className="text-[#173D6E]">
                  {clearDayKey
                    ? WEEK_DAYS.find((day) => day.key === clearDayKey)?.label
                    : ""}
                </strong>{" "}
                no grupo{" "}
                <strong className="text-[#173D6E]">
                  {subgroup.SUBGRUPO_GER_REND}
                </strong>{" "}
                serão zerados e salvos automaticamente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="mt-4 rounded-lg border border-[#C88A9B] bg-[#F3D9E0] p-3 text-xs font-bold text-[#8F1239]">
              Esta ação libera toda a produção do dia para ser redistribuída
              entre outros contratos.
            </div>
            <AlertDialogFooter className="mt-5">
              <AlertDialogCancel
                className="h-10"
                onClick={() => setClearDayKey(null)}
              >
                Manter alocações
              </AlertDialogCancel>
              <AlertDialogAction
                className="h-10 bg-[#8F1239] hover:bg-[#74102F]"
                onClick={() => clearDayKey && void clearDay(clearDayKey)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Limpar e salvar
              </AlertDialogAction>
            </AlertDialogFooter>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={basisDayKey !== null}
        onOpenChange={(next) => {
          if (!next) setBasisDayKey(null);
        }}
      >
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto border-[#A9B7C2] p-0">
          <div className="bg-[#173D6E] px-6 py-5 text-white">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#CCD8E2]">
              Memória de cálculo
            </p>
            <DialogHeader>
              <DialogTitle className="mt-1 text-xl font-black text-white">
                Produção de {basisDefinition?.label} · {dayLabel(basisDay)}
              </DialogTitle>
              <DialogDescription className="text-[#D9E2EA]">
                Dados usados para projetar o grupo {subgroup.SUBGRUPO_GER_REND}.
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="space-y-4 p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <MiniMetric label="Animais da escala" value={quantity.format(Number(basisDay?.ANIMAIS_ESCALA || 0))} />
              <MiniMetric label="Simulação manual" value={`+ ${quantity.format(Number(basisDay?.ANIMAIS_SIMULADOS || 0))}`} tone="amber" />
              <MiniMetric label="Total considerado" value={quantity.format(Number(basisDay?.ANIMAIS_TOTAL || 0))} tone="green" />
            </div>
            <div className="rounded-xl border border-[#C6D5E1] bg-[#F4F7FA] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-wider text-[#173D6E]">Origem e médias</p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[#173D6E] px-2.5 py-1 text-[9px] font-black text-white">Escala oficial</span>
                  {Number(basisDay?.ANIMAIS_SIMULADOS || 0) > 0 && (
                    <span className="rounded-full bg-[#5B2C6F] px-2.5 py-1 text-[9px] font-black text-white">
                      Simulação {basisDay?.SIMULACAO_MODO === "COMPLETAR" ? "para completar" : "adicional"}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                <p className="flex justify-between gap-4"><span className="text-[#60778D]">Arroba média da escala</span><strong className="text-[#173D6E]">{kg.format(Number(basisDay?.ARROBA_MEDIA_ESCALA || 0))} @</strong></p>
                <p className="flex justify-between gap-4"><span className="text-[#60778D]">Arroba média simulada</span><strong className="text-[#5B2C6F]">{kg.format(Number(basisDay?.ARROBA_MEDIA_SIMULACAO || 0))} @</strong></p>
                <p className="flex justify-between gap-4"><span className="text-[#60778D]">Média final ponderada</span><strong className="text-[#173D6E]">{kg.format(Number(basisDay?.ARROBA_MEDIA_TOTAL || 0))} @</strong></p>
                <p className="flex justify-between gap-4"><span className="text-[#60778D]">Carcaça líquida</span><strong className="text-[#173D6E]">{kg.format(Number(basisDay?.PESO_CARCACA_LIQUIDO_KG || 0))} kg</strong></p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <MiniMetric label="Produção projetada" value={`${quantity.format(basisAvailablePieces)} pç`} />
              <MiniMetric label="Peso médio da peça" value={`${kg.format(basisWeightPerPiece)} kg`} tone="amber" />
              <MiniMetric label="Já direcionado" value={`${quantity.format(basisUsedPieces)} pç`} tone="red" />
              <MiniMetric label="Ainda livre" value={`${quantity.format(Math.max(0, basisAvailablePieces - basisUsedPieces))} pç`} tone="green" />
            </div>
            {!basisDay && (
              <div className="rounded-lg border border-[#C88A9B] bg-[#F3E5E9] p-3 text-xs font-bold text-[#8F1239]">
                Não existe escala nem simulação cadastrada para este dia.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={detailItem !== null}
        onOpenChange={(next) => {
          if (!next) setDetailItem(null);
        }}
      >
        <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto border-[#A9B7C2] p-0">
          <div className="bg-[#173D6E] px-6 py-5 text-white">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#CCD8E2]">Consulta do contrato</p>
            <DialogHeader>
              <DialogTitle className="mt-1 text-xl font-black text-white">
                Contrato {detailContract?.NROCONTRATO || detailItem?.NROCONTRATO}
              </DialogTitle>
              <DialogDescription className="text-[#D9E2EA]">{detailContract?.CLIENTE || detailItem?.CLIENTE}</DialogDescription>
            </DialogHeader>
          </div>
          <div className="space-y-4 p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <MiniMetric label="Data de embarque" value={displayDate(detailContract?.DTA_EMBARQUE)} />
              <MiniMetric label={`Saldo do grupo ${subgroup.SUBGRUPO_GER_REND}`} value={`${kg.format(Number(detailGroupBalance))} kg`} tone="amber" />
              <MiniMetric label="Itens do contrato" value={quantity.format(detailContract?.PRODUTOS.length || 0)} tone="green" />
            </div>
            <div className="overflow-hidden rounded-xl border border-[#C6D5E1]">
              <div className="grid grid-cols-[90px_minmax(220px,1fr)_130px_140px] bg-[#E7ECEF] px-3 py-2 text-[10px] font-black uppercase text-[#173D6E]">
                <span>Produto</span><span>Descrição</span><span className="text-right">Contratado</span><span className="text-right">Saldo a planejar</span>
              </div>
              <div className="max-h-[42vh] overflow-y-auto">
                {detailContract?.PRODUTOS.map((product) => {
                  const current = Number(product.SEQPRODUTO) === Number(detailItem?.SEQPRODUTO);
                  return (
                    <div key={product.SEQPRODUTO} className={`grid grid-cols-[90px_minmax(220px,1fr)_130px_140px] items-center border-t px-3 py-3 text-xs ${current ? "border-[#8F1239] bg-[#F3E5E9] text-[#6E1230]" : "border-[#D7E0E7] bg-white text-[#49667F]"}`}>
                      <strong className={current ? "text-[#8F1239]" : "text-[#173D6E]"}>{product.SEQPRODUTO}</strong>
                      <span className="pr-3 font-bold">{product.DESCRICAO}{current && <span className="ml-2 rounded-full bg-[#8F1239] px-2 py-0.5 text-[8px] font-black uppercase text-white">item analisado</span>}</span>
                      <strong className="text-right">{kg.format(Number(product.PESO_CONTRATO || 0))} kg</strong>
                      <strong className={`text-right ${current ? "text-[#8F1239]" : "text-[#173D6E]"}`}>{kg.format(Number(product.SALDO_A_PLANEJAR || 0))} kg</strong>
                    </div>
                  );
                })}
                {!detailContract?.PRODUTOS.length && <p className="p-6 text-center text-sm font-semibold text-[#60778D]">Os detalhes dos itens deste contrato não estão disponíveis.</p>}
              </div>
            </div>
            <p className="text-[10px] font-semibold text-[#60778D]">O item em análise fica destacado em vinho para facilitar a conferência com a projeção aberta.</p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function MiniMetric({
  label,
  value,
  tone = "blue",
}: {
  label: string;
  value: string;
  tone?: "blue" | "green" | "amber" | "red";
}) {
  const style =
    tone === "green"
      ? "border-[#7B91A3] bg-[#E2E8EC] text-[#173D6E]"
      : tone === "amber"
        ? "border-[#B7A4C4] bg-[#F0EAF4] text-[#5B2C6F]"
        : tone === "red"
          ? "border-[#C88A9B] bg-[#F3D9E0] text-[#8F1239]"
          : "border-[#A9B7C2] bg-[#E7ECEF] text-[#173D6E]";
  return (
    <div className={`rounded-lg border p-2.5 ${style}`}>
      <p className="text-[9px] font-black uppercase tracking-wider">{label}</p>
      <p className="mt-1 text-base font-black">{value}</p>
    </div>
  );
}

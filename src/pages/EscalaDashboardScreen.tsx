import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  BadgeCheck,
  CalendarDays,
  CalendarRange,
  CircleDollarSign,
  ClipboardList,
  FileDown,
  Loader2,
  ShieldCheck,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { consultarEscala } from "@/services/escala";
import type { EscalaLinha } from "@/types/escala";
import {
  calculatePlanningTotals,
  getAgrotoolsPlannedTotal,
  getEmpresaLogada,
  getOrderTotal,
  getUniquePlanningRecords,
  parseLocalDate,
} from "@/lib/escala-planning";

const numberFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});

const decimalFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const currencyFormat = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percentFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const DASHBOARD_PDF_WIDTH = 1920;
const DASHBOARD_PDF_SCALE = 2;

const MONTH_OPTIONS = [
  { value: "01", label: "Janeiro" },
  { value: "02", label: "Fevereiro" },
  { value: "03", label: "Março" },
  { value: "04", label: "Abril" },
  { value: "05", label: "Maio" },
  { value: "06", label: "Junho" },
  { value: "07", label: "Julho" },
  { value: "08", label: "Agosto" },
  { value: "09", label: "Setembro" },
  { value: "10", label: "Outubro" },
  { value: "11", label: "Novembro" },
  { value: "12", label: "Dezembro" },
] as const;

type DashboardDateBasis = "scale" | "order";

interface DailyAggregate {
  day: string;
  label: string;
  totalAnimals: number;
  china: number;
  agrotools: number;
}

interface PeriodBucket {
  key: string;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  totalAnimals: number;
  china: number;
  agrotools: number;
  averageAnimalsPerDay: number;
  averageChinaPerDay: number;
  averageAgrotoolsPerDay: number;
  days: DailyAggregate[];
}

interface BuyerAggregate {
  code: number | null;
  buyer: string;
  china: number;
  agrotools: number;
  animals: number;
}

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getReferenceDate = (
  row: EscalaLinha,
  dateBasis: DashboardDateBasis,
) => {
  const value = dateBasis === "order" ? row.DTAPEDIDO : row.DATA_ABATE;
  return value?.split("T")[0] || "";
};

const getMonthKey = (value: string) => value.slice(0, 7);

const formatShortDate = (value: string) => {
  const date = parseLocalDate(value);
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
  });
};

const getChinaTotal = (row: EscalaLinha) =>
  toNumber(row.QTD_CHINA_VACA) + toNumber(row.QTD_CHINA_BOI);

const getWeightedArrobas = (row: EscalaLinha) =>
  toNumber(row.ARROBAS_VACA) * toNumber(row.QTD_VACA) +
  toNumber(row.ARROBAS_BOI) * toNumber(row.QTD_BOI);

const getArrobasHeads = (row: EscalaLinha) =>
  (toNumber(row.ARROBAS_VACA) > 0 ? toNumber(row.QTD_VACA) : 0) +
  (toNumber(row.ARROBAS_BOI) > 0 ? toNumber(row.QTD_BOI) : 0);

const getBuyerCode = (row: EscalaLinha) => {
  const candidates = [
    row.ID_COMPRADOR_ESCALA,
    row.SEQCOMPRADOR_ERP,
    row.SEQCOMPRADOR,
  ];

  for (const candidate of candidates) {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return null;
};

const getBuyerName = (row: EscalaLinha) =>
  String(
    row.COMPRADOR_ESCALA ||
      row.COMPRADOR_EXIBICAO ||
      row.COMPRADOR_ERP ||
      row.COMPRADOR ||
      "NÃO INFORMADO",
  )
    .trim()
    .toUpperCase();

const getIsoWeekInfo = (value: string) => {
  const date = parseLocalDate(value);
  const temporary = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const day = temporary.getUTCDay() || 7;
  temporary.setUTCDate(temporary.getUTCDate() + 4 - day);
  const isoYear = temporary.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(
    ((temporary.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );

  const monday = new Date(temporary);
  monday.setUTCDate(temporary.getUTCDate() - 3);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    isoYear,
    isoWeek,
    key: `${isoYear}-W${String(isoWeek).padStart(2, "0")}`,
    start: `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, "0")}-${String(monday.getUTCDate()).padStart(2, "0")}`,
    end: `${sunday.getUTCFullYear()}-${String(sunday.getUTCMonth() + 1).padStart(2, "0")}-${String(sunday.getUTCDate()).padStart(2, "0")}`,
  };
};

const buildDailyAggregates = (
  records: EscalaLinha[],
  dateBasis: DashboardDateBasis,
) => {
  const map = new Map<string, DailyAggregate>();

  for (const row of records) {
    const day = getReferenceDate(row, dateBasis);
    if (!day) continue;

    const current = map.get(day) || {
      day,
      label: formatShortDate(day),
      totalAnimals: 0,
      china: 0,
      agrotools: 0,
    };

    current.totalAnimals += getOrderTotal(row);
    current.china += getChinaTotal(row);
    current.agrotools += getAgrotoolsPlannedTotal(row);
    map.set(day, current);
  }

  return Array.from(map.values()).sort((a, b) => a.day.localeCompare(b.day));
};

const groupDailyByWeek = (
  days: DailyAggregate[],
  useMonthOrder: boolean,
): PeriodBucket[] => {
  const map = new Map<string, PeriodBucket>();

  for (const day of days) {
    const weekInfo = getIsoWeekInfo(day.day);
    const current = map.get(weekInfo.key) || {
      key: weekInfo.key,
      label: `Semana ${String(weekInfo.isoWeek).padStart(2, "0")}`,
      shortLabel: `S${String(weekInfo.isoWeek).padStart(2, "0")}`,
      rangeLabel: `${formatShortDate(weekInfo.start)} - ${formatShortDate(
        weekInfo.end,
      )}`,
      totalAnimals: 0,
      china: 0,
      agrotools: 0,
      averageAnimalsPerDay: 0,
      averageChinaPerDay: 0,
      averageAgrotoolsPerDay: 0,
      days: [],
    };

    current.totalAnimals += day.totalAnimals;
    current.china += day.china;
    current.agrotools += day.agrotools;
    current.days.push(day);
    map.set(weekInfo.key, current);
  }

  const buckets = Array.from(map.values()).sort((a, b) =>
    a.days[0].day.localeCompare(b.days[0].day),
  );

  return buckets.map((bucket, index) => {
    const size = bucket.days.length || 1;
    return {
      ...bucket,
      label: useMonthOrder
        ? `${index + 1}ª Semana`
        : `Semana ${bucket.shortLabel.replace("S", "")}`,
      averageAnimalsPerDay: bucket.totalAnimals / size,
      averageChinaPerDay: bucket.china / size,
      averageAgrotoolsPerDay: bucket.agrotools / size,
    };
  });
};

const buildBuyerAggregates = (records: EscalaLinha[]) => {
  const map = new Map<string, BuyerAggregate>();

  for (const row of records) {
    const code = getBuyerCode(row);
    const buyer = getBuyerName(row);
    const key = `${code ?? "SEM"}-${buyer}`;
    const current = map.get(key) || {
      code,
      buyer,
      china: 0,
      agrotools: 0,
      animals: 0,
    };

    current.china += getChinaTotal(row);
    current.agrotools += getAgrotoolsPlannedTotal(row);
    current.animals += getOrderTotal(row);
    map.set(key, current);
  }

  return Array.from(map.values()).sort((a, b) => b.animals - a.animals);
};

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#60758A]">
        {label}
      </span>
      <div className="relative">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full appearance-none rounded-xl border border-[#C9D6E2] bg-white px-3 pr-9 text-sm font-bold text-[#173D6E] shadow-sm outline-none transition focus:border-[#1B58A0] focus:ring-2 focus:ring-[#1B58A0]/15"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-[#8797A8]">
          ▼
        </span>
      </div>
    </label>
  );
}

function MetricCard({
  title,
  value,
  icon,
  accentClass,
  secondary,
}: {
  title: string;
  value: string;
  icon: ReactNode;
  accentClass: string;
  secondary?: string;
}) {
  return (
    <Card data-dashboard-pdf-metric className="w-[240px] min-w-0 shrink-0 snap-start overflow-hidden rounded-2xl border border-[#D6E1EB] bg-white shadow-[0_6px_20px_rgba(23,61,110,0.06)] sm:w-full">
      <div className={`h-1.5 ${accentClass}`} />
      <CardContent className="p-3 sm:p-3.5 xl:p-2.5 2xl:p-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${accentClass} text-white shadow-sm 2xl:h-10 2xl:w-10`}
          >
            {icon}
          </div>
          <p
            data-dashboard-pdf-metric-title
            className="min-w-0 flex-1 truncate whitespace-nowrap text-[9px] font-extrabold uppercase tracking-[0.04em] text-[#60758A] 2xl:text-[10px]"
            title={title}
          >
            {title}
          </p>
        </div>
        <div data-dashboard-pdf-metric-values className="mt-2 flex min-w-0 flex-wrap items-baseline gap-1 overflow-visible">
          <p
            data-dashboard-pdf-metric-value
            className="min-w-0 max-w-full whitespace-nowrap text-[26px] font-black leading-none text-[#173D6E] xl:text-[clamp(14px,1.35vw,23px)] 2xl:text-[24px]"
            title={value}
          >
            {value}
          </p>
          {secondary && (
            <span
              data-dashboard-pdf-metric-secondary
              className="inline-flex min-w-0 max-w-full shrink truncate whitespace-nowrap rounded-full border border-[#D6E3EF] bg-[#F3F8FC] px-1.5 py-0.5 text-[9px] font-extrabold text-[#5A728A] 2xl:px-2 2xl:text-[10px]"
              title={secondary}
            >
              {secondary}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function EscalaDashboardScreen() {
  const { user } = useAuth();
  const [dateBasis, setDateBasis] = useState<DashboardDateBasis>("scale");
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState(
    String(new Date().getMonth() + 1).padStart(2, "0"),
  );
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [yearLines, setYearLines] = useState<EscalaLinha[]>([]);
  const reportRef = useRef<HTMLDivElement | null>(null);

  const nroempresa = getEmpresaLogada(user);

  useEffect(() => {
    const loadYearLines = async () => {
      setLoading(true);

      try {
        const queryEndYear =
          dateBasis === "order" ? Number(selectedYear) + 1 : selectedYear;
        const data = await consultarEscala({
          nroempresa,
          data_inicio: `${selectedYear}-01-01`,
          data_fim: `${queryEndYear}-12-31`,
        });
        setYearLines(Array.isArray(data) ? data : []);
      } finally {
        setLoading(false);
      }
    };

    void loadYearLines();
  }, [dateBasis, nroempresa, selectedYear]);

  const insertedRecords = useMemo(
    () =>
      getUniquePlanningRecords(yearLines).filter((row) => {
        const scaleId = Number(row.ID_ESCALA);
        return Number.isFinite(scaleId) && scaleId > 0;
      }),
    [yearLines],
  );

  const referenceYearRecords = useMemo(
    () =>
      insertedRecords.filter((row) =>
        getReferenceDate(row, dateBasis).startsWith(`${selectedYear}-`),
      ),
    [dateBasis, insertedRecords, selectedYear],
  );

  const filteredRecords = useMemo(
    () =>
      referenceYearRecords.filter(
      (row) =>
        getMonthKey(getReferenceDate(row, dateBasis)) ===
        `${selectedYear}-${selectedMonth}`,
      ),
    [dateBasis, referenceYearRecords, selectedMonth, selectedYear],
  );

  const dailyAggregates = useMemo(
    () => buildDailyAggregates(filteredRecords, dateBasis),
    [dateBasis, filteredRecords],
  );

  const periodBuckets = useMemo(
    () => groupDailyByWeek(dailyAggregates, true),
    [dailyAggregates],
  );

  const buyerAggregates = useMemo(
    () => buildBuyerAggregates(filteredRecords),
    [filteredRecords],
  );

  const displayBuyerAggregates = useMemo(
    () => buyerAggregates.filter((item) => item.code !== 1 && item.animals > 0),
    [buyerAggregates],
  );

  const buyerChartData = useMemo(
    () => displayBuyerAggregates.slice(0, 8),
    [displayBuyerAggregates],
  );

  const dashboardTotals = useMemo(
    () => calculatePlanningTotals(filteredRecords),
    [filteredRecords],
  );

  const totalAnimals = dailyAggregates.reduce(
    (total, item) => total + item.totalAnimals,
    0,
  );
  const totalChina = dailyAggregates.reduce((total, item) => total + item.china, 0);
  const totalNonChina = Math.max(0, totalAnimals - totalChina);
  const totalAgrotools = dailyAggregates.reduce(
    (total, item) => total + item.agrotools,
    0,
  );
  const averageArrobasBase = filteredRecords.reduce(
    (total, row) => total + getWeightedArrobas(row),
    0,
  );
  const averageArrobasHeads = filteredRecords.reduce(
    (total, row) => total + getArrobasHeads(row),
    0,
  );
  const averageArrobas =
    averageArrobasHeads > 0 ? averageArrobasBase / averageArrobasHeads : 0;

  const chartData = useMemo(
    () =>
      periodBuckets.map((bucket) => ({
        label: bucket.shortLabel,
        range: bucket.rangeLabel,
        china: bucket.china,
        nonChina: Math.max(0, bucket.totalAnimals - bucket.china),
      })),
    [periodBuckets],
  );

  const dateBasisLabel =
    dateBasis === "order" ? "data do pedido (compra)" : "data da escala";

  const rangeDescription = useMemo(() => {
    const suffix = ` • Por ${dateBasisLabel}`;
    const monthLabel =
      MONTH_OPTIONS.find((option) => option.value === selectedMonth)?.label ||
      selectedMonth;
    return `${monthLabel} de ${selectedYear} agrupado por semana${suffix}`;
  }, [dateBasisLabel, selectedMonth, selectedYear]);

  const cards = [
    {
      title: "Média por Dia",
      value: decimalFormat.format(totalAnimals / Math.max(1, dailyAggregates.length)),
      icon: <CalendarDays className="h-6 w-6" />,
      accentClass: "bg-[#2563EB]",
      secondary: `${dailyAggregates.length} dias`,
    },
    {
      title: "Valor Médio",
      value: currencyFormat.format(dashboardTotals.averagePaid),
      icon: <CircleDollarSign className="h-6 w-6" />,
      accentClass: "bg-[#7C3AED]",
    },
    {
      title: "@ Médio",
      value: averageArrobas > 0 ? decimalFormat.format(averageArrobas) : "0,0",
      icon: <CalendarRange className="h-6 w-6" />,
      accentClass: "bg-[#D9485F]",
      secondary: "@",
    },
    {
      title: "% Boi",
      value:
        totalAnimals > 0
          ? `${percentFormat.format((dashboardTotals.bulls / totalAnimals) * 100)}%`
          : "0,0%",
      icon: <TrendingUp className="h-6 w-6" />,
      accentClass: "bg-[#0F766E]",
      secondary: `${numberFormat.format(dashboardTotals.bulls)} bois`,
    },
    {
      title: dateBasis === "order" ? "Animais comprados" : "Animais escalados",
      value: numberFormat.format(totalAnimals),
      icon: <ClipboardList className="h-6 w-6" />,
      accentClass: "bg-[#173D6E]",
    },
    {
      title: "% China",
      value:
        totalAnimals > 0
          ? `${percentFormat.format((totalChina / totalAnimals) * 100)}%`
          : "0,0%",
      secondary: `${numberFormat.format(totalChina)} animais`,
      icon: <BadgeCheck className="h-6 w-6" />,
      accentClass: "bg-[#F59E0B]",
    },
    {
      title: "Não China",
      value: numberFormat.format(totalNonChina),
      secondary:
        totalAnimals > 0
          ? `${percentFormat.format((totalNonChina / totalAnimals) * 100)}%`
          : "0,0%",
      icon: <ShieldCheck className="h-6 w-6" />,
      accentClass: "bg-[#173D6E]",
    },
    {
      title: "% Agrotools",
      value:
        totalAnimals > 0
          ? `${percentFormat.format((totalAgrotools / totalAnimals) * 100)}%`
          : "0,0%",
      secondary: `${numberFormat.format(totalAgrotools)} animais`,
      icon: <ShieldCheck className="h-6 w-6" />,
      accentClass: "bg-[#0F9F6E]",
    },
  ];

  const handleExportPdf = async () => {
    const report = reportRef.current;
    if (!report || loading || exportingPdf || dailyAggregates.length === 0) return;

    setExportingPdf(true);
    try {
      await document.fonts?.ready;
      const [{ default: html2canvas }, { default: JsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);
      const captureWidth = DASHBOARD_PDF_WIDTH;
      const captureScale = DASHBOARD_PDF_SCALE;
      const captureSection = (section: "overview" | "buyers") =>
        html2canvas(report, {
          scale: captureScale,
          useCORS: true,
          logging: false,
          backgroundColor: "#F5F8FB",
          width: captureWidth,
          windowWidth: captureWidth,
          onclone: (clonedDocument) => {
            const clonedReport = clonedDocument.getElementById("escala-dashboard-report");
            if (clonedReport) {
              clonedReport.style.width = `${captureWidth}px`;
              clonedReport.style.maxWidth = "none";
              clonedReport.style.boxSizing = "border-box";
              clonedReport.style.margin = "0";
              const clonedContainer = clonedReport.parentElement;
              if (clonedContainer) {
                clonedContainer.style.width = `${captureWidth}px`;
                clonedContainer.style.maxWidth = "none";
                clonedContainer.style.padding = "0";
                clonedContainer.style.margin = "0";
              }
            }
            clonedDocument.documentElement.style.width = `${captureWidth}px`;
            clonedDocument.body.style.width = `${captureWidth}px`;
            clonedDocument.body.style.minWidth = `${captureWidth}px`;
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-section]")
              .forEach((element) => {
                if (element.dataset.dashboardPdfSection !== section) {
                  element.style.display = "none";
                }
              });
            clonedDocument
              .querySelectorAll<HTMLElement>(".overflow-x-auto")
              .forEach((element) => {
                element.style.overflow = "visible";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>(".truncate")
              .forEach((element) => {
                element.style.overflow = "visible";
                element.style.textOverflow = "clip";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-metrics]")
              .forEach((element) => {
                element.style.display = "grid";
                element.style.gridTemplateColumns = "repeat(8, minmax(0, 1fr))";
                element.style.gap = "12px";
                element.style.width = "100%";
                element.style.margin = "0";
                element.style.padding = "0";
                element.style.overflow = "visible";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-metric]")
              .forEach((element) => {
                element.style.width = "100%";
                element.style.minWidth = "0";
                element.style.minHeight = "112px";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-metric-title]")
              .forEach((element) => {
                element.style.fontSize = "10px";
                element.style.lineHeight = "15px";
                element.style.overflow = "visible";
                element.style.textOverflow = "clip";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-metric-values]")
              .forEach((element) => {
                element.style.display = "flex";
                element.style.flexWrap = "wrap";
                element.style.overflow = "visible";
                element.style.rowGap = "4px";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-metric-value]")
              .forEach((element) => {
                element.style.fontSize = "22px";
                element.style.lineHeight = "28px";
                element.style.flexShrink = "1";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-metric-secondary]")
              .forEach((element) => {
                element.style.maxWidth = "100%";
                element.style.lineHeight = "14px";
                element.style.overflow = "visible";
                element.style.textOverflow = "clip";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-buyer-row]")
              .forEach((element) => {
                element.style.height = "46px";
              });
            clonedDocument
              .querySelectorAll<HTMLElement>("[data-dashboard-pdf-buyer-name]")
              .forEach((element) => {
                element.style.lineHeight = "20px";
                element.style.overflow = "visible";
                element.style.textOverflow = "clip";
              });
          },
        });

      const overviewCanvas = await captureSection("overview");
      const buyersCanvas = await captureSection("buyers");
      const pdf = new JsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
        compress: true,
      });
      pdf.setProperties({
        title: `Dashboard da Escala - ${rangeDescription}`,
        subject: "Indicadores mensais da Escala",
        creator: "Vértice",
      });
      const margin = 5;
      const footerHeight = 5;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const printableWidth = pageWidth - margin * 2;
      const printableHeight = pageHeight - margin * 2 - footerHeight;

      const addCanvasPage = (canvas: HTMLCanvasElement, pageNumber: number) => {
        if (pageNumber > 1) pdf.addPage("a4", "landscape");
        const scale = Math.min(
          printableWidth / canvas.width,
          printableHeight / canvas.height,
        );
        const imageWidth = canvas.width * scale;
        const imageHeight = canvas.height * scale;
        const x = (pageWidth - imageWidth) / 2;
        pdf.addImage(
          canvas.toDataURL("image/png"),
          "PNG",
          x,
          margin,
          imageWidth,
          imageHeight,
          undefined,
          "SLOW",
        );
        pdf.setFontSize(8);
        pdf.setTextColor(96, 117, 138);
        pdf.text(`Vértice · Dashboard da Escala · página ${pageNumber}/2`, pageWidth / 2, pageHeight - 3, { align: "center" });
      };

      addCanvasPage(overviewCanvas, 1);
      addCanvasPage(buyersCanvas, 2);
      pdf.save(`dashboard-escala-${selectedYear}-${selectedMonth}.pdf`);
      toast.success("PDF do Dashboard da Escala gerado com sucesso.");
    } catch (exportError) {
      console.error("Falha ao exportar o Dashboard da Escala em PDF:", exportError);
      toast.error("Não foi possível gerar o PDF do Dashboard da Escala.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F8FB] p-3 sm:p-5 lg:p-8">
      <div
        id="escala-dashboard-report"
        ref={reportRef}
        className="mx-auto max-w-[1680px] space-y-4 sm:space-y-6"
      >
        <header className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#E27A1D]">
              Módulo Escala
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-[#173D6E] sm:text-3xl">
              Dashboard da Escala
            </h1>
            <p className="mt-2 max-w-3xl text-sm font-medium text-[#60758A]">
              Acompanhamento macro do mês por data da escala ou pela data em que
              o pedido foi comprado.
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row xl:w-auto">
            <div className="flex items-center rounded-2xl border border-[#D6E1EB] bg-white px-4 py-3 text-xs font-semibold text-[#60758A] shadow-sm">
              {rangeDescription}
            </div>
            <Button
              type="button"
              data-html2canvas-ignore
              disabled={loading || dailyAggregates.length === 0 || exportingPdf}
              onClick={() => void handleExportPdf()}
              className="h-11 gap-2 rounded-xl bg-[#173D6E] px-4 font-black text-white shadow-sm hover:bg-[#214F84]"
            >
              {exportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
              {exportingPdf ? "Gerando PDF..." : "Exportar PDF"}
            </Button>
          </div>
        </header>

        <Card className="overflow-hidden rounded-2xl border border-[#D3DEE9] bg-white shadow-[0_4px_18px_rgba(23,61,110,0.05)]">
          <div className="h-1 bg-[#173D6E]" />
          <CardContent className="space-y-4 p-3 sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FilterSelect
                label="Data-base"
                value={dateBasis}
                onChange={(value) =>
                  setDateBasis(value as DashboardDateBasis)
                }
                options={[
                  { value: "scale", label: "Data da escala" },
                  { value: "order", label: "Data do pedido (compra)" },
                ]}
              />

              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#60758A]">
                  Mês analisado
                </span>
                <Input
                  type="month"
                  value={`${selectedYear}-${selectedMonth}`}
                  onChange={(event) => {
                    if (!event.target.value) return;
                    const [year, month] = event.target.value.split("-");
                    setSelectedYear(year);
                    setSelectedMonth(month);
                  }}
                  className="h-10 min-w-0 rounded-xl border-[#C9D6E2] font-bold text-[#173D6E]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#60758A]">
              <Badge
                variant="outline"
                className="border-[#C9D6E2] bg-[#F7FAFC] text-[#173D6E]"
              >
                Filtrando por {dateBasisLabel}
              </Badge>
              {dateBasis === "order" && (
                <span>
                  Pedidos sem <strong>DTAPEDIDO</strong> não entram no cálculo.
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        {loading ? (
          <Card className="rounded-2xl border border-[#D3DEE9] bg-white shadow-[0_4px_18px_rgba(23,61,110,0.04)]">
            <CardContent className="flex min-h-[320px] flex-col items-center justify-center">
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-[#1B58A0]" />
              <p className="text-sm font-bold text-[#60758A]">
                Carregando painel da escala...
              </p>
            </CardContent>
          </Card>
        ) : dailyAggregates.length === 0 ? (
          <Card className="rounded-2xl border border-[#D3DEE9] bg-white shadow-[0_4px_18px_rgba(23,61,110,0.04)]">
            <CardContent className="p-10 text-center text-sm font-semibold text-[#718297]">
              Nenhum registro com {dateBasisLabel} foi encontrado para os filtros
              selecionados.
            </CardContent>
          </Card>
        ) : (
          <>
            <div data-dashboard-pdf-section="overview" data-dashboard-pdf-metrics className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-4 xl:grid-cols-8">
              {cards.map((card) => (
                <MetricCard key={card.title} {...card} />
              ))}
            </div>

            <div data-dashboard-pdf-section="overview" className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
              <Card className="overflow-hidden rounded-2xl border border-[#D3DEE9] bg-white shadow-[0_4px_18px_rgba(23,61,110,0.05)]">
                <CardHeader className="border-b border-[#E3EAF1] bg-[#F8FBFD]">
                  <CardTitle className="text-lg font-black text-[#173D6E]">
                    China x Não China no período
                  </CardTitle>
                  <CardDescription className="font-medium text-[#60758A]">
                    Comparativo por {dateBasisLabel} no agrupamento selecionado.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto p-3 sm:p-4">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.08em] text-[#60758A] sm:hidden">
                    Deslize para visualizar todo o gráfico
                  </p>
                  <div className="h-[280px] min-w-[540px] sm:h-[320px] sm:min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} barGap={10} margin={{ top: 20, right: 8, left: -12 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#D9E2EC" />
                        <XAxis dataKey="label" stroke="#60758A" tickLine={false} />
                        <YAxis stroke="#60758A" tickLine={false} />
                        <Tooltip
                          formatter={(value: number, name: string) => [
                            numberFormat.format(value),
                            name === "china" ? "China" : "Não China",
                          ]}
                          labelFormatter={(label) => {
                            const item = chartData.find((entry) => entry.label === label);
                            return item?.range || label;
                          }}
                        />
                        <Legend
                          formatter={(value) =>
                            value === "china" ? "China" : "Não China"
                          }
                        />
                        <Bar dataKey="china" name="china" radius={[6, 6, 0, 0]} fill="#F59E0B">
                          <LabelList
                            dataKey="china"
                            position="top"
                            fill="#B85B00"
                            fontSize={11}
                            fontWeight={800}
                            formatter={(value: number) => numberFormat.format(value)}
                          />
                        </Bar>
                        <Bar dataKey="nonChina" name="nonChina" radius={[6, 6, 0, 0]} fill="#173D6E">
                          <LabelList
                            dataKey="nonChina"
                            position="top"
                            fill="#173D6E"
                            fontSize={11}
                            fontWeight={800}
                            formatter={(value: number) => numberFormat.format(value)}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

                <Card className="overflow-hidden rounded-2xl border border-[#D3DEE9] bg-white shadow-[0_4px_18px_rgba(23,61,110,0.05)]">
                  <CardHeader className="border-b border-[#E3EAF1] bg-[#F8FBFD]">
                    <CardTitle className="text-base font-black text-[#173D6E]">
                      Compradores com mais animais
                    </CardTitle>
                    <CardDescription className="font-medium text-[#60758A]">
                      Considera apenas compradores com código diferente de 1.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-3 sm:p-4">
                    <div className="h-[280px] w-full sm:h-[320px]">
                      {buyerChartData.length === 0 ? (
                        <div className="flex h-full items-center justify-center text-sm font-semibold text-[#60758A]">
                          Nenhum comprador elegível no recorte atual.
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={buyerChartData}
                            layout="vertical"
                            margin={{ top: 8, right: 44, bottom: 8, left: 0 }}
                            barCategoryGap="24%"
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="#D9E2EC"
                              horizontal={false}
                            />
                            <XAxis
                              type="number"
                              stroke="#60758A"
                              tickLine={false}
                              axisLine={false}
                              allowDecimals={false}
                            />
                            <YAxis
                              type="category"
                              dataKey="buyer"
                              width={112}
                              tickLine={false}
                              axisLine={false}
                              tick={{ fill: "#173D6E", fontSize: 11, fontWeight: 700 }}
                              tickFormatter={(value: string) =>
                                value.length > 17 ? `${value.slice(0, 15)}...` : value
                              }
                            />
                            <Tooltip
                              formatter={(value: number) => [
                                numberFormat.format(value),
                                "Animais",
                              ]}
                              cursor={{ fill: "#EEF4FA" }}
                            />
                            <Bar
                              dataKey="animals"
                              name="Animais"
                              fill="#173D6E"
                              radius={[0, 6, 6, 0]}
                              maxBarSize={24}
                            >
                              <LabelList
                                dataKey="animals"
                                position="right"
                                fill="#173D6E"
                                fontSize={11}
                                fontWeight={800}
                                formatter={(value: number) => numberFormat.format(value)}
                              />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                </CardContent>
              </Card>
            </div>

            <Card data-dashboard-pdf-section="buyers" className="overflow-hidden rounded-2xl border border-[#D3DEE9] bg-white shadow-[0_4px_18px_rgba(23,61,110,0.05)]">
              <CardHeader className="border-b border-[#E3EAF1] bg-[#F8FBFD]">
                <CardTitle className="text-lg font-black text-[#173D6E]">
                  Compradores no recorte
                </CardTitle>
                <CardDescription className="font-medium text-[#60758A]">
                  Consolidação por comprador usando {dateBasisLabel}.
                </CardDescription>
              </CardHeader>
              <CardContent className="min-w-0 p-0">
                <table className="w-full table-fixed border-collapse text-xs sm:text-sm">
                  <colgroup>
                    <col className="w-[55%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#F8FBFD] text-[#173D6E]">
                      <th className="border-b border-r border-[#D7E2EC] px-4 py-3 text-left text-[10px] font-extrabold uppercase tracking-[0.08em]">
                        Comprador
                      </th>
                      <th className="border-b border-r border-[#D7E2EC] px-4 py-3 text-right text-[10px] font-extrabold uppercase tracking-[0.08em]">
                        Animais
                      </th>
                      <th className="border-b border-r border-[#D7E2EC] px-4 py-3 text-right text-[10px] font-extrabold uppercase tracking-[0.08em]">
                        China
                      </th>
                      <th className="border-b px-4 py-3 text-right text-[10px] font-extrabold uppercase tracking-[0.08em]">
                        Agrotools
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayBuyerAggregates.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-10 text-center text-sm font-semibold text-[#718297]"
                        >
                          Nenhum comprador elegível encontrado para o filtro atual.
                        </td>
                      </tr>
                    ) : (
                      displayBuyerAggregates.map((buyer) => (
                        <tr
                          key={`${buyer.code ?? "SEM"}-${buyer.buyer}`}
                          data-dashboard-pdf-buyer-row
                          className="border-b border-[#EDF2F7] last:border-b-0"
                        >
                          <td className="border-r border-[#EDF2F7] px-2 py-3 font-extrabold text-[#173D6E] sm:px-4">
                            <div className="flex min-w-0 items-center gap-2">
                              <UserRound className="h-4 w-4 text-[#1B58A0]" />
                              <span data-dashboard-pdf-buyer-name className="truncate" title={buyer.buyer}>
                                {buyer.buyer}
                              </span>
                            </div>
                          </td>
                          <td className="border-r border-[#EDF2F7] px-4 py-3 text-right font-extrabold text-[#173D6E]">
                            {numberFormat.format(buyer.animals)}
                          </td>
                          <td className="border-r border-[#EDF2F7] px-4 py-3 text-right font-extrabold text-[#B85B00]">
                            {numberFormat.format(buyer.china)}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold text-[#13795B]">
                            {numberFormat.format(buyer.agrotools)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

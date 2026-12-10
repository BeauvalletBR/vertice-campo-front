import type {
  WeeklyPlanningItem,
  WeeklyPlanningSubgroup,
  WeeklyPlanningWeek,
} from "@/services/weekly-planning";

interface WeeklyPlanningReportInput {
  week: WeeklyPlanningWeek;
  subgroups: WeeklyPlanningSubgroup[];
  totalAnimals: number;
  directedPercent: number;
  unassignedWeight: number;
}

const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

const DAYS = [
  { pieces: "PECAS_SEG", weight: "PESO_SEG", label: "SEG" },
  { pieces: "PECAS_TER", weight: "PESO_TER", label: "TER" },
  { pieces: "PECAS_QUA", weight: "PESO_QUA", label: "QUA" },
  { pieces: "PECAS_QUI", weight: "PESO_QUI", label: "QUI" },
  { pieces: "PECAS_SEX", weight: "PESO_SEX", label: "SEX" },
  { pieces: "PECAS_SAB", weight: "PESO_SAB", label: "SÁB" },
  { pieces: "PECAS_DOM", weight: "PESO_DOM", label: "DOM" },
] as const;

const formatDate = (value?: string | null) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "-";
};

const dayLabel = (value?: string | null) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "-";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return `${weekday.toUpperCase()} ${match[3]}/${match[2]}`;
};

const destinationLabel = (item: WeeklyPlanningItem) => {
  if (item.DESTINO_TIPO === "MI") return "MI";
  if (item.DESTINO_TIPO === "SV") return "SEM VENDA";
  return "CONTRATO";
};

const allocationDay = (
  item: WeeklyPlanningItem,
  piecesKey: typeof DAYS[number]["pieces"],
  weightKey: typeof DAYS[number]["weight"],
) => {
  const pieces = Number(item[piecesKey] || 0);
  const weight = Number(item[weightKey] || 0);
  return pieces || weight
    ? `${quantity.format(pieces)} pç\n${decimal.format(weight)} kg`
    : "-";
};

const loadImageDataUrl = async (url: string) => {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

export async function exportWeeklyPlanningPdf({
  week,
  subgroups,
  totalAnimals,
  directedPercent,
  unassignedWeight,
}: WeeklyPlanningReportInput) {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadImageDataUrl(`${window.location.origin}/logo.png`),
  ]);

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3", compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const navy: [number, number, number] = [23, 61, 110];
  const red: [number, number, number] = [181, 18, 43];
  const generatedAt = new Date().toLocaleString("pt-BR");
  const subgroupMap = new Map(
    subgroups.map((item) => [item.SUBGRUPO_GER_REND.trim().toUpperCase(), item]),
  );

  const drawPageHeader = (title: string) => {
    doc.setFillColor(...navy);
    doc.rect(0, 0, pageWidth, 4, "F");
    if (logo) doc.addImage(logo, "PNG", margin, 7, 20, 15, undefined, "FAST");
    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(title, 35, 13);
    doc.setFontSize(9);
    doc.setTextColor(88, 111, 132);
    doc.text(`${formatDate(week.DATA_INICIO)} a ${formatDate(week.DATA_FIM)} · ${week.STATUS.replaceAll("_", " ")}`, 35, 19);
    doc.text(week.NOME, pageWidth - margin, 13, { align: "right" });
  };

  drawPageHeader("Vértice | Planejamento semanal");
  const cards = [
    ["ANIMAIS PREVISTOS", quantity.format(totalAnimals)],
    ["PRODUÇÃO DIRECIONADA", `${decimal.format(directedPercent)}%`],
    ["PESO SEM DESTINO", `${decimal.format(unassignedWeight)} kg`],
    ["ITENS DIRECIONADOS", quantity.format(week.ITENS.length)],
  ];
  const cardGap = 3;
  const cardWidth = (pageWidth - margin * 2 - cardGap * (cards.length - 1)) / cards.length;
  cards.forEach(([label, value], index) => {
    const x = margin + index * (cardWidth + cardGap);
    doc.setFillColor(241, 246, 250);
    doc.setDrawColor(205, 218, 231);
    doc.roundedRect(x, 27, cardWidth, 18, 2, 2, "FD");
    doc.setTextColor(91, 113, 134);
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.text(label, x + 4, 33);
    doc.setTextColor(...navy);
    doc.setFontSize(13);
    doc.text(value, x + 4, 41);
  });

  autoTable(doc, {
    startY: 51,
    margin: { left: margin, right: margin, bottom: 13 },
    head: [["DIA", "ANIMAIS ESCALA", "SIMULADOS", "TOTAL", "@ MÉDIA", "CHINA", "% CHINA", "PEÇAS DISP.", "CARCAÇA LÍQUIDA"]],
    body: [...week.DIAS_PRODUCAO]
      .sort((a, b) => String(a.DATA).localeCompare(String(b.DATA)))
      .map((day) => [
        dayLabel(day.DATA),
        quantity.format(Number(day.ANIMAIS_ESCALA || 0)),
        quantity.format(Number(day.ANIMAIS_SIMULADOS || 0)),
        quantity.format(Number(day.ANIMAIS_TOTAL || 0)),
        decimal.format(Number(day.ARROBA_MEDIA_TOTAL || 0)),
        quantity.format(Number(day.ANIMAIS_CHINA_TOTAL || 0)),
        `${decimal.format(Number(day.PCT_CHINA_TOTAL || 0))}%`,
        quantity.format(Number(day.PECAS_DISPONIVEIS || 0)),
        `${decimal.format(Number(day.PESO_CARCACA_LIQUIDO_KG || 0))} kg`,
      ]),
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8, cellPadding: 2.4, lineColor: [215, 225, 234], lineWidth: 0.15, textColor: [48, 72, 95], halign: "right" },
    headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
    columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 32 } },
  });

  if (week.OBSERVACAO?.trim()) {
    const finalY = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 51;
    doc.setFontSize(8);
    doc.setTextColor(75, 96, 117);
    doc.setFont("helvetica", "bold");
    doc.text("OBSERVAÇÃO DA SEMANA", margin, finalY + 8);
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(week.OBSERVACAO, pageWidth - margin * 2), margin, finalY + 13);
  }

  const sortedItems = [...week.ITENS].sort((first, second) =>
    String(first.MACRO || "").localeCompare(String(second.MACRO || ""), "pt-BR")
    || first.SUBGRUPO_GER_REND.localeCompare(second.SUBGRUPO_GER_REND, "pt-BR")
    || destinationLabel(first).localeCompare(destinationLabel(second), "pt-BR")
    || first.NROCONTRATO.localeCompare(second.NROCONTRATO, "pt-BR"),
  );

  const allocationRows = sortedItems.map((item) => {
      const subgroup = subgroupMap.get(item.SUBGRUPO_GER_REND.trim().toUpperCase());
      const contract = item.DESTINO_TIPO === "CONTRATO"
        ? `${item.NROCONTRATO || "-"}\n${item.CLIENTE || ""}`
        : "-";
      return [
        subgroup?.MACRO || item.MACRO || "-",
        item.SUBGRUPO_GER_REND || "-",
        `${destinationLabel(item)}\n${item.ORIGEM || "MANUAL"}`,
        contract,
        `${item.SEQPRODUTO || "-"} · ${item.DESCRICAO_PRODUTO || "Referência do grupo"}`,
        `${decimal.format(Number(item.RENDIMENTO_PCT || 0))}%`,
        ...DAYS.map((day) => allocationDay(item, day.pieces, day.weight)),
        `${quantity.format(Number(item.TOTAL_PECAS || 0))} pç\n${decimal.format(Number(item.PESO_PROJETADO || 0))} kg`,
        `${decimal.format(Number(item.SALDO_APOS_PLANEJAMENTO || 0))} kg`,
      ];
  });

  const rowsPerPage = 16;
  const allocationPages = allocationRows.length
    ? Array.from({ length: Math.ceil(allocationRows.length / rowsPerPage) }, (_, index) =>
        allocationRows.slice(index * rowsPerPage, (index + 1) * rowsPerPage),
      )
    : [[]];

  allocationPages.forEach((pageRows) => {
    doc.addPage("a3", "landscape");
    drawPageHeader("Alocação completa por contrato e destino");
    autoTable(doc, {
      startY: 27,
      margin: { top: 27, right: margin, bottom: 13, left: margin },
      head: [[
        "GRUPO", "SUBGRUPO", "DESTINO / ORIGEM", "CONTRATO / CLIENTE", "PRODUTO", "REND.",
        ...DAYS.map((day) => day.label), "TOTAL", "SALDO APÓS",
      ]],
      body: pageRows,
      theme: "grid",
      rowPageBreak: "avoid",
      styles: {
        font: "helvetica",
        fontSize: 6.6,
        cellPadding: 1.7,
        lineColor: [210, 221, 231],
        lineWidth: 0.12,
        textColor: [43, 66, 89],
        valign: "middle",
        overflow: "linebreak",
        minCellHeight: 8,
      },
      headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: "bold", halign: "center", fontSize: 6.5 },
      alternateRowStyles: { fillColor: [247, 250, 252] },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: "bold" },
        1: { cellWidth: 27, fontStyle: "bold" },
        2: { cellWidth: 24 },
        3: { cellWidth: 39 },
        4: { cellWidth: 44 },
        5: { cellWidth: 13, halign: "right" },
        6: { cellWidth: 21, halign: "right" },
        7: { cellWidth: 21, halign: "right" },
        8: { cellWidth: 21, halign: "right" },
        9: { cellWidth: 21, halign: "right" },
        10: { cellWidth: 21, halign: "right" },
        11: { cellWidth: 21, halign: "right" },
        12: { cellWidth: 21, halign: "right" },
        13: { cellWidth: 25, halign: "right", fontStyle: "bold" },
        14: { cellWidth: 24, halign: "right" },
      },
    });
  });

  if (!sortedItems.length) {
    doc.setTextColor(...red);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Nenhuma alocação foi registrada nesta semana.", margin, 38);
  }

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(215, 225, 234);
    doc.line(margin, pageHeight - 8, pageWidth - margin, pageHeight - 8);
    doc.setTextColor(91, 113, 134);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(`Emitido em ${generatedAt}`, margin, pageHeight - 4.5);
    doc.text(`Página ${page} de ${totalPages}`, pageWidth - margin, pageHeight - 4.5, { align: "right" });
  }

  doc.setProperties({
    title: `Planejamento semanal - ${week.NOME}`,
    subject: "Produção e alocações completas da semana",
    author: "Vértice",
    creator: "Vértice",
  });
  doc.save(`planejamento-semanal-${String(week.DATA_INICIO).slice(0, 10)}.pdf`);
}

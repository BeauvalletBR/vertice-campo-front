export interface EscalaAnaliseMensalReportDay {
  date: string;
  animals: number;
  bulls: number;
  cows: number;
  china: number;
  agrotools: number;
}

export interface EscalaAnaliseMensalReportWeek {
  week: number;
  start: string;
  end: string;
  animals: number;
  bulls: number;
  cows: number;
  china: number;
  agrotools: number;
  days: EscalaAnaliseMensalReportDay[];
}

export interface EscalaAnaliseMensalReportSection {
  title: string;
  description: string;
  color: [number, number, number];
  weeks: EscalaAnaliseMensalReportWeek[];
}

interface EscalaAnaliseMensalReportInput {
  monthValue: string;
  monthLabel: string;
  sections: EscalaAnaliseMensalReportSection[];
}

const numberFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});

const formatDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const formatDay = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  const label = new Date(year, month - 1, day, 12).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
  return label.replace(".", "");
};

const getLocalIsoDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const softenColor = (
  color: [number, number, number],
  whiteRatio = 0.86,
): [number, number, number] =>
  color.map((channel) => Math.round(channel + (255 - channel) * whiteRatio)) as [number, number, number];

const getTotals = (weeks: EscalaAnaliseMensalReportWeek[]) =>
  weeks.reduce(
    (total, week) => ({
      animals: total.animals + week.animals,
      bulls: total.bulls + week.bulls,
      cows: total.cows + week.cows,
      china: total.china + week.china,
      agrotools: total.agrotools + week.agrotools,
    }),
    { animals: 0, bulls: 0, cows: 0, china: 0, agrotools: 0 },
  );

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

export async function exportEscalaAnaliseMensalPdf({
  monthValue,
  monthLabel,
  sections,
}: EscalaAnaliseMensalReportInput) {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadImageDataUrl(`${window.location.origin}/logo.png`),
  ]);

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const generatedAt = new Date().toLocaleString("pt-BR");

  doc.setProperties({
    title: `Análise mensal da Escala - ${monthLabel}`,
    subject: "Comparação semanal pela data da escala e pela data de compra",
    author: "Vértice",
    creator: "Vértice",
  });

  const drawHeader = (
    section: EscalaAnaliseMensalReportSection,
    totals: ReturnType<typeof getTotals>,
  ) => {
    doc.setFillColor(...section.color);
    doc.rect(0, 0, pageWidth, 4, "F");
    if (logo) doc.addImage(logo, "PNG", margin, 7, 19, 15, undefined, "FAST");

    doc.setTextColor(23, 61, 110);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("Vértice | Análise mensal da Escala", 34, 12);
    doc.setFontSize(9.5);
    doc.setTextColor(...section.color);
    doc.text(section.title, 34, 18);

    doc.setTextColor(96, 117, 138);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(monthLabel, pageWidth - margin, 11.5, { align: "right" });
    doc.text(section.description, pageWidth - margin, 17, { align: "right" });

    const metrics = [
      ["ANIMAIS", totals.animals],
      ["BOIS", totals.bulls],
      ["VACAS", totals.cows],
      ["CHINA", totals.china],
      ["AGROTOOLS", totals.agrotools],
    ] as const;
    const gap = 2;
    const cardWidth = (pageWidth - margin * 2 - gap * (metrics.length - 1)) / metrics.length;

    metrics.forEach(([label, value], index) => {
      const x = margin + index * (cardWidth + gap);
      doc.setFillColor(244, 248, 252);
      doc.setDrawColor(205, 218, 231);
      doc.roundedRect(x, 25, cardWidth, 14, 2, 2, "FD");
      doc.setTextColor(96, 117, 138);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.text(label, x + 3, 30);
      doc.setTextColor(...section.color);
      doc.setFontSize(12);
      doc.text(numberFormat.format(value), x + 3, 36);
    });
  };

  sections.forEach((section, sectionIndex) => {
    if (sectionIndex > 0) doc.addPage("a4", "landscape");
    const totals = getTotals(section.weeks);
    drawHeader(section, totals);

    if (section.weeks.length === 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(96, 117, 138);
      doc.text("Nenhum registro encontrado no período selecionado.", margin, 52);
      return;
    }

    const body: Array<Array<string>> = [];
    const today = getLocalIsoDate();
    const todayRowIndexes = new Set<number>();
    section.weeks.forEach((week) => {
      week.days.forEach((day) => {
        if (day.date === today) todayRowIndexes.add(body.length);
        body.push([
          `S${String(week.week).padStart(2, "0")}`,
          day.date === today ? `${formatDay(day.date)}  •  HOJE` : formatDay(day.date),
          numberFormat.format(day.animals),
          numberFormat.format(day.bulls),
          numberFormat.format(day.cows),
          numberFormat.format(day.china),
          numberFormat.format(day.agrotools),
        ]);
      });
      body.push([
        `TOTAL S${String(week.week).padStart(2, "0")}`,
        `${formatDate(week.start)} a ${formatDate(week.end)}`,
        numberFormat.format(week.animals),
        numberFormat.format(week.bulls),
        numberFormat.format(week.cows),
        numberFormat.format(week.china),
        numberFormat.format(week.agrotools),
      ]);
    });

    autoTable(doc, {
      startY: 44,
      margin: { top: 44, right: margin, bottom: 13, left: margin },
      head: [["SEMANA", "DATA / PERÍODO", "ANIMAIS", "BOIS", "VACAS", "CHINA", "AGROTOOLS"]],
      body,
      theme: "grid",
      styles: {
        font: "helvetica",
        fontSize: 8,
        cellPadding: 2.2,
        lineColor: [218, 227, 236],
        lineWidth: 0.15,
        textColor: [50, 73, 96],
        valign: "middle",
      },
      headStyles: {
        fillColor: section.color,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        halign: "center",
      },
      columnStyles: {
        0: { cellWidth: 24, fontStyle: "bold", halign: "center" },
        1: { cellWidth: 52 },
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right" },
        6: { halign: "right" },
      },
      didParseCell: (data) => {
        if (data.section === "body" && todayRowIndexes.has(data.row.index)) {
          data.cell.styles.fillColor = softenColor(section.color);
          data.cell.styles.textColor = section.color;
          data.cell.styles.fontStyle = "bold";
        }
        if (
          data.section === "body" &&
          String(data.row.raw[0] || "").startsWith("TOTAL")
        ) {
          data.cell.styles.fillColor = [236, 242, 248];
          data.cell.styles.textColor = section.color;
          data.cell.styles.fontStyle = "bold";
        }
      },
    });
  });

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(218, 227, 236);
    doc.line(margin, pageHeight - 8, pageWidth - margin, pageHeight - 8);
    doc.setTextColor(96, 117, 138);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(`Emitido em ${generatedAt}`, margin, pageHeight - 4.5);
    doc.text(`Página ${page} de ${totalPages}`, pageWidth - margin, pageHeight - 4.5, {
      align: "right",
    });
  }

  doc.save(`analise-mensal-escala-${monthValue}.pdf`);
}

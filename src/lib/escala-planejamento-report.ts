import type { EscalaLinha } from "@/types/escala";
import {
  buildScaleExcelReportLines,
  calculateScaleExcelLineTotals,
  countScaleExcelDaysWithAnimals,
} from "@/lib/escala-excel";

interface ScalePlanningPdfOptions {
  rows: EscalaLinha[];
  selectedWeek: string;
  dateStart: string;
  dateEnd: string;
}

const integerFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});

const decimalFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const currencyFormat = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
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

export async function exportScalePlanningToPdf({
  rows,
  selectedWeek,
  dateStart,
  dateEnd,
}: ScalePlanningPdfOptions) {
  const reportLines = buildScaleExcelReportLines(rows);
  if (reportLines.length === 0) {
    throw new Error("Não existem animais para exportar nesta semana.");
  }

  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadImageDataUrl(`${window.location.origin}/logo.png`),
  ]);

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a3",
    compress: true,
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const weekNumber = selectedWeek.split("W")[1] || selectedWeek;
  const generatedAt = new Date().toLocaleString("pt-BR");

  const totals = reportLines.reduce(
    (result, line) => {
      const calculated = calculateScaleExcelLineTotals(line);
      result.animals += line.animals;
      result.arrobas += calculated.totalArrobas;
      result.value += calculated.totalValue;
      if (line.sex === "BOI") result.bulls += line.animals;
      else result.cows += line.animals;
      return result;
    },
    { animals: 0, bulls: 0, cows: 0, arrobas: 0, value: 0 },
  );
  const daysWithAnimals = Math.max(1, countScaleExcelDaysWithAnimals(reportLines));

  doc.setProperties({
    title: `Escala de abate - Semana ${weekNumber}`,
    subject: `Planejamento completo de ${formatDate(dateStart)} a ${formatDate(dateEnd)}`,
    author: "Vértice",
    creator: "Vértice",
  });

  const drawPageHeader = () => {
    doc.setFillColor(16, 49, 88);
    doc.rect(0, 0, pageWidth, 4, "F");
    if (logo) doc.addImage(logo, "PNG", margin, 16, 15, 12, undefined, "FAST");

    doc.setTextColor(16, 49, 88);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Vértice | Planejamento da Escala", 31, 21.5);
    doc.setFontSize(8.5);
    doc.text(`Semana ${weekNumber} - ${formatDate(dateStart)} a ${formatDate(dateEnd)}`, 31, 27);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(96, 117, 138);
    doc.text(`Emitido em ${generatedAt}`, pageWidth - margin, 21, { align: "right" });
    doc.text("Planejamento semanal completo", pageWidth - margin, 27, { align: "right" });

    const metrics = [
      ["ANIMAIS", integerFormat.format(totals.animals)],
      ["BOIS", integerFormat.format(totals.bulls)],
      ["VACAS", integerFormat.format(totals.cows)],
      ["DIAS COM ESCALA", integerFormat.format(daysWithAnimals)],
      ["MÉDIA/DIA", decimalFormat.format(totals.animals / daysWithAnimals)],
      ["TOTAL @", decimalFormat.format(totals.arrobas)],
      ["VALOR PREVISTO", currencyFormat.format(totals.value)],
    ];
    const gap = 3;
    const metricWidth = (pageWidth - margin * 2 - gap * (metrics.length - 1)) / metrics.length;
    metrics.forEach(([label, value], index) => {
      const x = margin + index * (metricWidth + gap);
      doc.setFillColor(241, 246, 250);
      doc.setDrawColor(199, 214, 227);
      doc.roundedRect(x, 31, metricWidth, 14, 2, 2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.2);
      doc.setTextColor(96, 117, 138);
      doc.text(label, x + 3, 36);
      doc.setFontSize(9.5);
      doc.setTextColor(23, 61, 110);
      doc.text(value, x + 3, 42);
    });
  };

  const tableRows = reportLines.map((line) => {
      const calculated = calculateScaleExcelLineTotals(line);
      return [
        formatDate(line.date),
        line.producer,
        line.sex,
        integerFormat.format(line.animals),
        line.arrobasPerAnimal === null ? "-" : decimalFormat.format(line.arrobasPerAnimal),
        decimalFormat.format(calculated.totalArrobas),
        line.unitPrice === null ? "-" : currencyFormat.format(line.unitPrice),
        currencyFormat.format(calculated.totalValue),
      ];
  });

  autoTable(doc, {
    startY: 50,
    margin: { top: 50, right: margin, bottom: 15, left: margin },
    showHead: "everyPage",
    rowPageBreak: "avoid",
    theme: "grid",
    head: [["DATA", "PRODUTOR", "SEXO", "ANIMAIS", "@/ANIMAL", "TOTAL @", "VALOR @", "VALOR TOTAL"]],
    body: tableRows,
      styles: {
        font: "helvetica",
        fontSize: 8.5,
        cellPadding: 2.5,
        lineColor: [201, 216, 229],
        lineWidth: 0.15,
        textColor: [25, 55, 84],
        valign: "middle",
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: [23, 61, 110],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        halign: "center",
        minCellHeight: 8,
      },
      footStyles: {
        fillColor: [229, 237, 244],
        textColor: [16, 49, 88],
        fontStyle: "bold",
        minCellHeight: 8,
      },
      alternateRowStyles: { fillColor: [247, 250, 252] },
      columnStyles: {
        0: { cellWidth: 27, halign: "center" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 22, halign: "center" },
        3: { cellWidth: 25, halign: "right" },
        4: { cellWidth: 27, halign: "right" },
        5: { cellWidth: 29, halign: "right" },
        6: { cellWidth: 31, halign: "right" },
        7: { cellWidth: 37, halign: "right" },
    },
  });

  const detailFinalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 50;
  let summaryStartY = detailFinalY + 5;
  if (summaryStartY + 19 > pageHeight - 15) {
    doc.addPage("a3", "landscape");
    summaryStartY = 50;
  }

  autoTable(doc, {
    startY: summaryStartY,
    margin: { right: margin, bottom: 15, left: margin },
    theme: "grid",
    head: [["RESUMO DA SEMANA", "LINHAS", "ANIMAIS", "TOTAL @", "VALOR PREVISTO"]],
    body: [[
      `${formatDate(dateStart)} a ${formatDate(dateEnd)}`,
      integerFormat.format(reportLines.length),
      integerFormat.format(totals.animals),
      decimalFormat.format(totals.arrobas),
      currencyFormat.format(totals.value),
    ]],
    styles: {
      font: "helvetica",
      fontSize: 9,
      cellPadding: 3,
      lineColor: [201, 216, 229],
      lineWidth: 0.15,
      textColor: [16, 49, 88],
      halign: "right",
    },
    headStyles: {
      fillColor: [229, 237, 244],
      textColor: [16, 49, 88],
      fontStyle: "bold",
      halign: "center",
    },
    bodyStyles: { fontStyle: "bold" },
    columnStyles: { 0: { halign: "left" } },
  });

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    drawPageHeader();
    doc.setDrawColor(210, 221, 231);
    doc.line(margin, pageHeight - 9, pageWidth - margin, pageHeight - 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(96, 117, 138);
    doc.text("Vértice - Planejamento da Escala", margin, pageHeight - 5);
    doc.text(`Página ${page} de ${pageCount}`, pageWidth - margin, pageHeight - 5, { align: "right" });
  }

  doc.save(`Escala de abate - Semana ${weekNumber}.pdf`);
}

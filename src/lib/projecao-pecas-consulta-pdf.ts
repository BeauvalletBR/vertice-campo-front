import type {
  ProjecaoPecasAnimal,
  ProjecaoPecasConsultaDesossaOrdem,
} from "@/services/projecao-pecas";

export interface ProjecaoPecasConsultaPdfInput {
  titulo: string;
  dataReferencia: string;
  modo: "ABATE" | "DESOSSA";
  ordens: ProjecaoPecasConsultaDesossaOrdem[];
  animais: ProjecaoPecasAnimal[];
}

const texto = (valor: unknown) => String(valor ?? "").trim();

const formatarData = (valor?: string | null) => {
  if (!valor) return "-";
  const partes = valor.slice(0, 10).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : valor;
};

const chaveAnimal = (animal: ProjecaoPecasAnimal) =>
  `${texto(animal.data_abate)}|${texto(animal.lote)}|${texto(animal.animal)}`;

const contagemClasses = (animais: ProjecaoPecasAnimal[]) => {
  const contagens = new Map<string, number>();
  animais.forEach((animal) => {
    const classe = texto(animal.classe) || "Sem classificação";
    contagens.set(classe, (contagens.get(classe) || 0) + 1);
  });
  return [...contagens.entries()]
    .sort(([primeira], [segunda]) => primeira.localeCompare(segunda, "pt-BR"))
    .map(([classe, quantidade]) => `${classe}: ${quantidade}`)
    .join(" | ");
};

export async function criarPdfConsultaProjecaoPecas({
  titulo,
  dataReferencia,
  modo,
  ordens,
  animais,
}: ProjecaoPecasConsultaPdfInput): Promise<ArrayBuffer> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const navy: [number, number, number] = [23, 61, 110];
  const blue: [number, number, number] = [36, 90, 134];
  const line: [number, number, number] = [193, 208, 220];
  const muted: [number, number, number] = [82, 106, 128];

  doc.setFillColor(...navy);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(titulo, 12, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    `${modo === "DESOSSA" ? "Data de desossa" : "Data de abate"}: ${formatarData(dataReferencia)} - ${animais.length} animal(is) no relatório`,
    12,
    18,
  );
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, pageWidth - 12, 18, { align: "right" });

  let currentY = 31;
  if (modo === "DESOSSA" && ordens.length) {
    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Resumo das ordens selecionadas", 12, currentY);
    autoTable(doc, {
      startY: currentY + 3,
      head: [["Ordem", "Nome", "Datas de abate", "Já utilizados", "Disponíveis", "Classificações disponíveis"]],
      body: ordens.map((ordem) => {
        const animaisOrdem = animais.filter((animal) => animal.ordens_candidatas?.includes(ordem.NROORDEM));
        const unicos = new Set(animaisOrdem.map(chaveAnimal));
        return [
          String(ordem.NROORDEM),
          ordem.DESCRICAO || "Sem descrição",
          ordem.DATAS_ABATE.map(formatarData).join(", ") || "Sem data vinculada",
          ordem.SEQUENCIAS_JA_UTILIZADAS,
          unicos.size,
          contagemClasses(animaisOrdem),
        ];
      }),
      theme: "grid",
      tableWidth: "wrap",
      styles: { font: "helvetica", fontSize: 8.2, cellPadding: 2.1, textColor: [35, 55, 75], lineColor: line, lineWidth: 0.15 },
      headStyles: { fillColor: blue, textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
      columnStyles: {
        0: { cellWidth: 18, halign: "center" },
        1: { cellWidth: 44 },
        2: { cellWidth: 32 },
        3: { cellWidth: 22, halign: "right" },
        4: { cellWidth: 23, halign: "right" },
        5: { cellWidth: 89 },
      },
      margin: { left: 12, right: 12 },
    });
    currentY = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || currentY + 20;
    currentY += 8;
  }

  doc.setTextColor(...navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Animais disponíveis", 12, currentY);
  doc.setTextColor(...muted);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("A lista respeita as ordens, classificações, pesquisa e linhas selecionadas na tela.", 12, currentY + 4.5);

  autoTable(doc, {
    startY: currentY + 7,
    head: [["Data de abate", "Sequencial", "Ordem", "Lote", "Avaliação", "Acabamento", "Classe", "Conformação"]],
    body: animais.map((animal) => [
      formatarData(animal.data_abate),
      texto(animal.animal) || "-",
      animal.ordens_candidatas?.join(", ") || "-",
      texto(animal.lote) || "-",
      texto(animal.data) || "-",
      texto(animal.acabamento) || "-",
      texto(animal.classe) || "Sem classificação",
      texto(animal.conformacao) || "-",
    ]),
    theme: "striped",
    tableWidth: "auto",
    styles: { font: "helvetica", fontSize: 8.4, cellPadding: 2.2, textColor: [35, 55, 75], lineColor: line, lineWidth: 0.1, valign: "middle", overflow: "linebreak" },
    headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.6, halign: "center", cellPadding: 2.4 },
    alternateRowStyles: { fillColor: [241, 246, 250] },
    columnStyles: {
      0: { cellWidth: 25, halign: "center", fontStyle: "bold" },
      1: { cellWidth: 21, halign: "right", fontStyle: "bold" },
      2: { cellWidth: 27, halign: "center", fontStyle: "bold" },
      3: { cellWidth: 17, halign: "center" },
      4: { cellWidth: 46 },
      5: { cellWidth: 29, halign: "center" },
      6: { cellWidth: 48 },
      7: { cellWidth: 48 },
    },
    margin: { left: 12, right: 12, bottom: 12 },
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      const height = doc.internal.pageSize.getHeight();
      doc.setDrawColor(...line);
      doc.line(12, height - 8, pageWidth - 12, height - 8);
      doc.setTextColor(...muted);
      doc.setFontSize(7);
      doc.text("Vértice PCP Digital - Consulta de Projeção de Peças", 12, height - 4.5);
      doc.text(`Página ${page}`, pageWidth - 12, height - 4.5, { align: "right" });
    },
  });

  return doc.output("arraybuffer");
}

export async function exportarPdfConsultaProjecaoPecas(input: ProjecaoPecasConsultaPdfInput) {
  const buffer = await criarPdfConsultaProjecaoPecas(input);
  const blob = new Blob([buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `consulta-projecao-pecas-${input.dataReferencia || "relatorio"}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

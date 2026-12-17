import type {
  ProjecaoPecasGrupoProjetado,
  ProjecaoPecasProjecaoResponse,
} from "@/services/projecao-pecas";

export interface ProjecaoPecasRelatorioSecao {
  dataAbate: string;
  camara: string;
  projecao: ProjecaoPecasProjecaoResponse;
}

export interface ProjecaoPecasRelatorioInput {
  geral: ProjecaoPecasProjecaoResponse;
  secoes: ProjecaoPecasRelatorioSecao[];
  quarteio: string;
  padraoCorte: string;
}

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

const formatarData = (valor?: string | null) => {
  if (!valor) return "Todas";
  const partes = String(valor).slice(0, 10).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : String(valor);
};

const linhasCortes = (grupos: ProjecaoPecasGrupoProjetado[]) => grupos.flatMap((grupo) =>
  grupo.SELECOES.map((selecao) => [
    grupo.GRUPO,
    selecao.NOME,
    selecao.SEQPRODUTOS.length ? selecao.SEQPRODUTOS.join(", ") : "Não vinculado",
    inteiro.format(selecao.QUANTIDADE_PROJETADA),
  ]),
);

export async function exportarRelatorioProjecaoPecas({
  geral,
  secoes,
  quarteio,
  padraoCorte,
}: ProjecaoPecasRelatorioInput) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const navy: [number, number, number] = [23, 61, 110];
  const blue: [number, number, number] = [36, 90, 134];
  const pale: [number, number, number] = [234, 241, 246];
  const line: [number, number, number] = [193, 208, 220];
  const muted: [number, number, number] = [82, 106, 128];
  const datas = geral.DATAS_ABATE || (geral.DTAABATE ? [geral.DTAABATE] : []);
  const periodo = datas.length === 1 ? formatarData(datas[0]) : `${datas.length} datas de abate`;

  const desenharCabecalho = (titulo = "Relatório de Projeção de Peças") => {
    doc.setFillColor(...navy);
    doc.rect(0, 0, pageWidth, 24, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(titulo, 12, 10.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(`Data de abate: ${periodo}  |  Quarteio: ${quarteio || "Todos"}  |  Padrão: ${padraoCorte}`, 12, 17);
    doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, pageWidth - 12, 17, { align: "right" });
  };

  const desenharRodape = () => {
    doc.setDrawColor(...line);
    doc.line(12, pageHeight - 8, pageWidth - 12, pageHeight - 8);
    doc.setTextColor(...muted);
    doc.setFontSize(7);
    doc.text("Vértice PCP Digital · Projeção baseada na matéria-prima ainda disponível", 12, pageHeight - 4.5);
    doc.text(`Página ${doc.getNumberOfPages()}`, pageWidth - 12, pageHeight - 4.5, { align: "right" });
  };

  desenharCabecalho();
  doc.setTextColor(...navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Resumo geral", 12, 31);

  const cards = [
    ["Datas analisadas", inteiro.format(datas.length || 1)],
    ["Câmaras detalhadas", inteiro.format(secoes.length)],
    ["Peças disponíveis", inteiro.format(geral.QUANTIDADE_DISPONIVEL)],
    ["Peso disponível", `${decimal.format(geral.PESO_LIQUIDO_DISPONIVEL)} kg`],
    ["Animais classificados", inteiro.format(geral.TOTAL_ANIMAIS_CLASSIFICADOS)],
    ["Cortes projetados", inteiro.format(geral.PROJECOES_PRODUTOS.reduce((total, grupo) => total + grupo.SELECOES.reduce((soma, selecao) => soma + selecao.QUANTIDADE_PROJETADA, 0), 0))],
  ];
  const cardWidth = (pageWidth - 24 - (cards.length - 1) * 3) / cards.length;
  cards.forEach(([rotulo, valor], indice) => {
    const x = 12 + indice * (cardWidth + 3);
    doc.setFillColor(...pale);
    doc.setDrawColor(...line);
    doc.roundedRect(x, 35, cardWidth, 17, 2, 2, "FD");
    doc.setTextColor(...muted);
    doc.setFontSize(6.8);
    doc.setFont("helvetica", "bold");
    doc.text(rotulo.toUpperCase(), x + 2.5, 40);
    doc.setTextColor(...navy);
    doc.setFontSize(11);
    doc.text(valor, x + 2.5, 47.5);
  });

  autoTable(doc, {
    startY: 57,
    head: [["Grupo", "Corte / seleção", "SEQPRODUTOS", "Total projetado"]],
    body: linhasCortes(geral.PROJECOES_PRODUTOS),
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8.2, cellPadding: 2, textColor: [35, 55, 75], lineColor: line, lineWidth: 0.12 },
    headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 45, fontStyle: "bold" }, 1: { cellWidth: 100 }, 2: { cellWidth: 75 }, 3: { cellWidth: 35, halign: "right", fontStyle: "bold" } },
    margin: { left: 12, right: 12, bottom: 12 },
    didDrawPage: desenharRodape,
  });

  for (const [indice, secao] of secoes.entries()) {
    doc.addPage("a4", "landscape");
    desenharCabecalho("Detalhamento por data de abate e câmara");
    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(`${formatarData(secao.dataAbate)} · ${secao.camara}`, 12, 33);
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(`Bloco ${indice + 1} de ${secoes.length}`, pageWidth - 12, 33, { align: "right" });

    autoTable(doc, {
      startY: 38,
      head: [["Peças disponíveis", "Peso líquido", "Animais classificados", "Sequências consultadas"]],
      body: [[
        inteiro.format(secao.projecao.QUANTIDADE_DISPONIVEL),
        `${decimal.format(secao.projecao.PESO_LIQUIDO_DISPONIVEL)} kg`,
        inteiro.format(secao.projecao.TOTAL_ANIMAIS_CLASSIFICADOS),
        inteiro.format(secao.projecao.SEQUENCIAS_CONSULTADAS?.length || 0),
      ]],
      theme: "grid",
      styles: { font: "helvetica", fontSize: 9, cellPadding: 2.5, halign: "center", lineColor: line, lineWidth: 0.12 },
      headStyles: { fillColor: blue, textColor: [255, 255, 255], fontStyle: "bold" },
      bodyStyles: { fillColor: pale, textColor: navy, fontStyle: "bold", fontSize: 11 },
      margin: { left: 12, right: 12 },
    });
    const finalY = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 55;
    autoTable(doc, {
      startY: finalY + 6,
      head: [["Grupo", "Corte / seleção", "SEQPRODUTOS", "Quantidade projetada"]],
      body: linhasCortes(secao.projecao.PROJECOES_PRODUTOS),
      theme: "striped",
      styles: { font: "helvetica", fontSize: 8.7, cellPadding: 2.2, textColor: [35, 55, 75], lineColor: line, lineWidth: 0.1 },
      headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [242, 247, 250] },
      columnStyles: { 0: { cellWidth: 45, fontStyle: "bold" }, 1: { cellWidth: 100 }, 2: { cellWidth: 75 }, 3: { cellWidth: 35, halign: "right", fontStyle: "bold" } },
      margin: { left: 12, right: 12, bottom: 12 },
      didDrawPage: desenharRodape,
    });
  }

  const nomeData = datas.length === 1 ? String(datas[0]).slice(0, 10) : "multiplas-datas";
  doc.save(`projecao-pecas-${nomeData}.pdf`);
}

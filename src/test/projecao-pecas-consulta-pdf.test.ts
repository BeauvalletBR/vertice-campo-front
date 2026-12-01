import { describe, expect, it } from "vitest";

import { criarPdfConsultaProjecaoPecas } from "@/lib/projecao-pecas-consulta-pdf";

describe("relatório PDF da consulta de projeção de peças", () => {
  it("gera um PDF com resumo das ordens e animais filtrados", async () => {
    const buffer = await criarPdfConsultaProjecaoPecas({
      titulo: "Consulta de classificação animal",
      dataReferencia: "2026-11-30",
      modo: "DESOSSA",
      ordens: [{
        NROORDEM: 14747,
        DESCRICAO: "DESOSSA EXPORTAÇÃO",
        DATAS_ABATE: ["2026-11-27"],
        SEQUENCIAS_JA_UTILIZADAS: 280,
      }],
      animais: [{
        animal: 155,
        lote: 2,
        data_abate: "2026-11-27",
        data: "27/11/2026 05:40",
        acabamento: "2-",
        classe: "Escasso-",
        ordens_candidatas: [14747],
      }],
    });

    const bytes = new Uint8Array(buffer);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("%PDF");
    expect(bytes.byteLength).toBeGreaterThan(5_000);
  });
});

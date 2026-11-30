import { describe, expect, it } from "vitest";

import { calculateSimulationPreview } from "@/components/weekly-planning/weekly-planning-simulation";

const day = (animals: number, average: number) => ({ ANIMAIS_ESCALA: animals, ARROBA_MEDIA_ESCALA: average });

describe("simulação diária do planejamento semanal", () => {
  it("completa somente a diferença para a meta", () => {
    expect(calculateSimulationPreview(day(477, 19.9), { mode: "COMPLETAR", quantity: 500, averageArroba: 20.5 }).simulatedAnimals).toBe(23);
  });

  it("recalcula o complemento quando a Escala aumenta", () => {
    expect(calculateSimulationPreview(day(450, 20), { mode: "COMPLETAR", quantity: 500, averageArroba: 21 }).simulatedAnimals).toBe(50);
  });

  it("nunca reduz a Escala quando ela ultrapassa a meta", () => {
    const result = calculateSimulationPreview(day(520, 20), { mode: "COMPLETAR", quantity: 500, averageArroba: 21 });
    expect(result.simulatedAnimals).toBe(0);
    expect(result.totalAnimals).toBe(520);
  });

  it("mantém o complemento fixo no modo adicionar", () => {
    expect(calculateSimulationPreview(day(477, 19.9), { mode: "ADICIONAR", quantity: 50, averageArroba: 20.5 }).totalAnimals).toBe(527);
  });

  it("permite simular um dia sem Escala", () => {
    const result = calculateSimulationPreview(day(0, 0), { mode: "ADICIONAR", quantity: 500, averageArroba: 20.5 });
    expect(result).toEqual({ simulatedAnimals: 500, totalAnimals: 500, weightedAverageArroba: 20.5 });
  });

  it("calcula a arroba final por média ponderada", () => {
    expect(calculateSimulationPreview(day(400, 19), { mode: "ADICIONAR", quantity: 100, averageArroba: 21 }).weightedAverageArroba).toBeCloseTo(19.4, 6);
  });

  it("evita divisão por zero em dia vazio", () => {
    expect(calculateSimulationPreview(day(0, 0), null).weightedAverageArroba).toBe(0);
  });
});

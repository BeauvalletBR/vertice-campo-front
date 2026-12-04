import type { SimulationMode, WeeklyPlanningDay } from "@/services/weekly-planning";

export interface SimulationDraft {
  mode: SimulationMode;
  quantity: number;
  averageArroba: number;
  chinaPercent: number;
}

export interface SimulationPreview {
  simulatedAnimals: number;
  totalAnimals: number;
  weightedAverageArroba: number;
}

export const calculateSimulationPreview = (
  day: Pick<WeeklyPlanningDay, "ANIMAIS_ESCALA" | "ARROBA_MEDIA_ESCALA">,
  draft: SimulationDraft | null,
): SimulationPreview => {
  const scaleAnimals = Math.max(0, Number(day.ANIMAIS_ESCALA || 0));
  const scaleAverage = Math.max(0, Number(day.ARROBA_MEDIA_ESCALA || 0));
  const informed = Math.max(0, Math.trunc(Number(draft?.quantity || 0)));
  const simulatedAnimals = !draft ? 0 : draft.mode === "COMPLETAR"
    ? Math.max(0, informed - scaleAnimals)
    : informed;
  const totalAnimals = scaleAnimals + simulatedAnimals;
  const simulatedAverage = Math.max(0, Number(draft?.averageArroba || 0));
  const weightedAverageArroba = totalAnimals > 0
    ? (scaleAnimals * scaleAverage + simulatedAnimals * simulatedAverage) / totalAnimals
    : 0;
  return { simulatedAnimals, totalAnimals, weightedAverageArroba };
};

export const draftFromDay = (day: WeeklyPlanningDay): SimulationDraft | null => {
  const mode = day.SIMULACAO_MODO;
  const currentSimulated = Math.max(0, Math.trunc(Number(day.ANIMAIS_SIMULADOS || 0)));
  if (!mode && currentSimulated <= 0) return null;
  return {
    mode: mode === "COMPLETAR" ? "COMPLETAR" : "ADICIONAR",
    quantity: mode === "COMPLETAR"
      ? Math.max(0, Math.trunc(Number(day.SIMULACAO_QUANTIDADE || 0)))
      : Math.max(0, Math.trunc(Number(day.SIMULACAO_QUANTIDADE ?? currentSimulated))),
    averageArroba: Math.max(0, Number(day.ARROBA_MEDIA_SIMULACAO || 0)),
    chinaPercent: Math.max(0, Number(day.PERCENTUAL_CHINA_SIMULACAO ?? day.PCT_CHINA_TOTAL ?? 0)),
  };
};

export const simulationSnapshot = (drafts: Record<string, SimulationDraft | null>) =>
  JSON.stringify(Object.entries(drafts).sort(([first], [second]) => first.localeCompare(second)));

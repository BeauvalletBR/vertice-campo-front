import { beforeEach, describe, expect, it, vi } from "vitest";

import { contractsApi } from "@/services/contracts";
import { weeklyPlanningApi } from "@/services/weekly-planning";

const jsonResponse = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => data,
}) as Response;

describe("cache de navegação dos módulos pesados", () => {
  beforeEach(() => {
    localStorage.setItem("jwt_token", "usuario-teste");
    localStorage.setItem("empresa_logada", "1");
    contractsApi.invalidatePanel();
    weeklyPlanningApi.invalidatePanel();
    vi.restoreAllMocks();
  });

  it("reabre Contratos sem consultar o painel novamente", async () => {
    const panel = { contratos: [], estoque: [] };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(panel));

    expect(await contractsApi.getPanel()).toBe(panel);
    expect(await contractsApi.getPanel()).toBe(panel);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("invalida Contratos depois de uma alteração", async () => {
    const panel = { contratos: [], estoque: [] };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => (
      String(input).includes("/contratos/painel")
        ? jsonResponse(panel)
        : jsonResponse({ success: true, message: "ok" })
    ));

    await contractsApi.getPanel();
    await contractsApi.removeProductQueue(10, null);
    await contractsApi.getPanel();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reabre Planejamento Semanal sem consultar o painel novamente", async () => {
    const panel = { semanas: [], contratos: [], subgrupos: [], produtos_configuracao: [] };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(panel));

    expect(await weeklyPlanningApi.getPanel()).toBe(panel);
    expect(await weeklyPlanningApi.getPanel()).toBe(panel);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("invalida Planejamento depois de uma alteração", async () => {
    const panel = { semanas: [], contratos: [], subgrupos: [], produtos_configuracao: [] };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => (
      String(input).includes("/planejamento-semanal/painel")
        ? jsonResponse(panel)
        : jsonResponse({ success: true, message: "ok" })
    ));

    await weeklyPlanningApi.getPanel();
    await weeklyPlanningApi.deleteItem(10);
    await weeklyPlanningApi.getPanel();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

import { getAuthHeaders, getBackendUrl } from "@/services/api";

export type QualidadeFormaProducao = 1 | 3;

export interface QualidadeBuscaResultado {
  success: boolean;
  data_base: string;
  data_inicial: string;
  data_final: string;
  forma_producao: QualidadeFormaProducao;
  forma_producao_descricao: string;
  total_caixas: number;
  novas: number;
  desbloqueadas_antes: number;
  ja_bloqueadas: number;
  ultimo_bloqueio?: string | null;
}

export interface QualidadeLoteBloqueado {
  data_base_bloqueio: string;
  forma_producao: QualidadeFormaProducao;
  forma_producao_descricao: string;
  caixas_bloqueadas: number;
  origem_bloqueio: "JANELA" | "MANUAL";
  codigo_barra_interno?: string | null;
  motivo_bloqueio?: string | null;
  bloqueado_por_nome?: string | null;
  bloqueado_em?: string | null;
}

interface QualidadeRespostaOperacao {
  success: boolean;
  message: string;
  bloqueadas_agora?: number;
  novas?: number;
  reativadas?: number;
  ja_bloqueadas?: number;
  caixas_desbloqueadas?: number;
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(getBackendUrl(path), {
    ...init,
    cache: "no-store",
    headers: {
      ...getAuthHeaders(Boolean(init?.body)),
      ...(init?.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) window.dispatchEvent(new Event("sessao-expirada"));
  if (!response.ok) {
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "Não foi possível concluir a operação de Qualidade.",
    );
  }
  return data as T;
};

export const qualidadeApi = {
  buscarCaixas: (dataInicial: string, dataFinal: string, formaProducao: QualidadeFormaProducao) =>
    request<QualidadeBuscaResultado>("/qualidade/bloqueio-producao/buscar", {
      method: "POST",
      body: JSON.stringify({
        data_inicial: dataInicial,
        data_final: dataFinal,
        forma_producao: formaProducao,
      }),
    }),

  bloquear: (payload: {
    dataInicial: string;
    dataFinal: string;
    formaProducao: QualidadeFormaProducao;
    motivo: string;
    incluirDesbloqueadas: boolean;
  }) =>
    request<QualidadeRespostaOperacao>("/qualidade/bloqueio-producao/bloquear", {
      method: "POST",
      body: JSON.stringify({
        data_inicial: payload.dataInicial,
        data_final: payload.dataFinal,
        forma_producao: payload.formaProducao,
        motivo: payload.motivo,
        incluir_desbloqueadas: payload.incluirDesbloqueadas,
      }),
    }),

  bloquearCaixa: (payload: { codigoBarra: string; motivo: string }) =>
    request<QualidadeRespostaOperacao & {
      codigo_barra: string;
      forma_producao: QualidadeFormaProducao;
      forma_producao_descricao: string;
      data_registro_caixa: string;
      data_bloqueio: string;
    }>("/qualidade/bloqueio-producao/bloquear-caixa", {
      method: "POST",
      body: JSON.stringify({
        codigo_barra: payload.codigoBarra,
        motivo: payload.motivo,
      }),
    }),

  bloquearCaixas: (payload: { codigosBarra: string[]; motivo: string }) =>
    request<QualidadeRespostaOperacao & { codigos_barra: string[] }>(
      "/qualidade/bloqueio-producao/bloquear-caixas",
      {
        method: "POST",
        body: JSON.stringify({
          codigos_barra: payload.codigosBarra,
          motivo: payload.motivo,
        }),
      },
    ),

  listarBloqueios: () =>
    request<{ success: boolean; lotes: QualidadeLoteBloqueado[] }>(
      "/qualidade/desbloqueio-producao/lotes",
    ),

  desbloquear: (payload: {
    motivo: string;
    lotes: QualidadeLoteBloqueado[];
  }) =>
    request<QualidadeRespostaOperacao>(
      "/qualidade/desbloqueio-producao/desbloquear",
      {
        method: "POST",
        body: JSON.stringify({
          motivo: payload.motivo,
          lotes: payload.lotes.map((lote) => ({
            data_base_bloqueio: lote.data_base_bloqueio,
            forma_producao: lote.forma_producao,
            codigo_barra_interno: lote.codigo_barra_interno || null,
          })),
        }),
      },
    ),
};

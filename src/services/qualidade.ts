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

export interface QualidadeTipoBloqueio {
  SEQTIPOBLOQUEIO: number;
  DESCRICAO: string;
  RELACIONADOPRODUCAO: "S" | "N";
  ATIVO: "S" | "N";
  TOTAL_UTILIZACOES?: number;
}

export interface QualidadeValidacaoCaixa {
  codigo_barra: string;
  situacao: "NOVA" | "BLOQUEADA" | "DESBLOQUEADA_ANTES" | "NAO_ENCONTRADA";
  data_registro?: string | null;
  forma_producao?: number | null;
  seq_bloqueio?: number | null;
  tipo_bloqueio?: string | null;
  data_bloqueio?: string | null;
  apta?: boolean;
}

export interface QualidadeBloqueioCabecalho {
  SEQBLOQUEIO: number;
  ORIGEM: "P" | "L";
  DTAINICIO?: string | null;
  DTAFIM?: string | null;
  FORMAPROGPRODUCAO?: number | null;
  MOTIVO: string;
  NOMEUSUARIO?: string | null;
  DTAINCLUSAO: string;
  SEQTIPOBLOQUEIO: number;
  TIPO_BLOQUEIO: string;
  CAIXAS_BLOQUEADAS: number;
}

export interface QualidadeBloqueioCaixaDetalhe {
  CODBARRAINTERNO: string;
  STATUS: number;
  DTAALTERACAO: string;
  DTAHORAREGISTRO?: string | null;
  FORMAPROGPRODUCAO?: number | null;
}

export interface QualidadeBloqueioDetalhe {
  success: boolean;
  bloqueio: QualidadeBloqueioCabecalho & { CODUSUARIO?: number | null };
  caixas: QualidadeBloqueioCaixaDetalhe[];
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
  listarTipos: (incluirInativos = false) =>
    request<{ success: boolean; tipos: QualidadeTipoBloqueio[] }>(
      `/qualidade/tipos-bloqueio?incluir_inativos=${incluirInativos ? "true" : "false"}`,
    ),

  salvarTipo: (payload: {
    seq?: number;
    descricao: string;
    relacionadoProducao: boolean;
    ativo: boolean;
  }) =>
    request<{ success: boolean; message?: string; seq_tipo_bloqueio?: number }>(
      payload.seq ? `/qualidade/tipos-bloqueio/${payload.seq}` : "/qualidade/tipos-bloqueio",
      {
        method: payload.seq ? "PUT" : "POST",
        body: JSON.stringify({
          descricao: payload.descricao,
          relacionado_producao: payload.relacionadoProducao,
          ativo: payload.ativo,
        }),
      },
    ),

  buscarPeriodoV2: (payload: {
    seqTipo: number;
    dataInicial: string;
    dataFinal: string;
    formaProducao?: number | null;
  }) =>
    request<{
      success: boolean;
      tipo: QualidadeTipoBloqueio;
      forma_producao?: number | null;
      total_caixas: number;
      novas: number;
      desbloqueadas_antes: number;
      ja_bloqueadas: number;
    }>("/qualidade/bloqueios/buscar", {
      method: "POST",
      body: JSON.stringify({
        seq_tipo_bloqueio: payload.seqTipo,
        data_inicial: payload.dataInicial,
        data_final: payload.dataFinal,
        forma_producao: payload.formaProducao ?? null,
      }),
    }),

  validarCaixaBloqueio: (codigoBarra: string) =>
    request<QualidadeValidacaoCaixa>("/qualidade/bloqueios/validar-caixa", {
      method: "POST",
      body: JSON.stringify({ codigo_barra: codigoBarra }),
    }),

  criarBloqueioV2: (payload: {
    seqTipo: number;
    origem: "P" | "L";
    motivo: string;
    dataInicial?: string | null;
    dataFinal?: string | null;
    formaProducao?: number | null;
    codigosBarra?: string[];
    incluirDesbloqueadas?: boolean;
  }) =>
    request<{
      success: boolean;
      message: string;
      seq_bloqueio: number;
      bloqueadas: number;
      ignoradas: number;
      erros: Array<{ codigo_barra: string; erro: string }>;
    }>("/qualidade/bloqueios", {
      method: "POST",
      body: JSON.stringify({
        seq_tipo_bloqueio: payload.seqTipo,
        origem: payload.origem,
        motivo: payload.motivo,
        data_inicial: payload.dataInicial ?? null,
        data_final: payload.dataFinal ?? null,
        forma_producao: payload.formaProducao ?? null,
        codigos_barra: payload.codigosBarra || [],
        incluir_desbloqueadas: payload.incluirDesbloqueadas || false,
      }),
    }),

  listarBloqueiosV2: () =>
    request<{ success: boolean; bloqueios: QualidadeBloqueioCabecalho[] }>(
      "/qualidade/desbloqueios",
    ),

  detalharBloqueioV2: (seqBloqueio: number) =>
    request<QualidadeBloqueioDetalhe>(
      `/qualidade/desbloqueios/${seqBloqueio}/detalhes`,
    ),

  validarCaixaDesbloqueio: (codigoBarra: string) =>
    request<QualidadeValidacaoCaixa>("/qualidade/desbloqueios/validar-caixa", {
      method: "POST",
      body: JSON.stringify({ codigo_barra: codigoBarra }),
    }),

  desbloquearV2: (payload: {
    motivo: string;
    seqBloqueios?: number[];
    codigosBarra?: string[];
  }) =>
    request<{
      success: boolean;
      message: string;
      desbloqueadas: number;
      ignoradas: number;
      erros: Array<{ codigo_barra: string; erro: string }>;
    }>("/qualidade/desbloqueios", {
      method: "POST",
      body: JSON.stringify({
        motivo: payload.motivo,
        seq_bloqueios: payload.seqBloqueios || [],
        codigos_barra: payload.codigosBarra || [],
      }),
    }),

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

import { getAuthHeaders, getBackendUrl } from "@/services/api";

export interface ConsultaCnpjConfig {
  ID_CONFIG: number;
  NOME: string;
  ORGANIZACAO: string;
  LIMITE_MENSAL: number;
  CONSUMO_EXTERNO: number;
  CONSUMO_LOCAL: number;
  SALDO_ESTIMADO: number;
  CACHE_DIAS: number;
  TOKEN_MASCARA: string;
  PADRAO: "S" | "N";
  ATIVO: "S" | "N";
  CRIADO_EM?: string;
  ULTIMA_UTILIZACAO?: string | null;
}

export interface ConsultaCnpjExecucao {
  ID_EXECUCAO: number;
  ID_CONFIG: number;
  USUARIO_NOME?: string;
  NOME_ARQUIVO?: string;
  NOME_ABA?: string;
  COLUNA_CNPJ?: string;
  STATUS: string;
  TOTAL_REGISTROS: number;
  EMPRESAS_UNICAS: number;
  CONSULTADOS: number;
  PENDENTES: number;
  ERROS: number;
  INVALIDOS: number;
  CACHE_INTERNO: number;
  SIMPLES_PURO: number;
  SIMPLES_HIBRIDO: number;
  MENSAGEM?: string | null;
  CRIADO_EM?: string;
  INICIADO_EM?: string | null;
  FINALIZADO_EM?: string | null;
  CONFIGURACAO_NOME?: string;
  ORGANIZACAO?: string;
}

export interface ConsultaCnpjItem {
  ID_ITEM: number;
  NUMERO_LINHA: number;
  CNPJ_ORIGINAL?: string;
  CNPJ_NORMALIZADO?: string | null;
  RAIZ_CNPJ?: string | null;
  VALIDO: "S" | "N";
  VALIDACAO?: string;
  RAZAO_SOCIAL?: string | null;
  CODIGO_REGIME?: string | null;
  DESCRICAO_REGIME?: string | null;
  REGIME_TRIBUTARIO?: string | null;
  SIMPLES_HIBRIDO?: string | null;
  DATA_INICIO_SIMPLES?: string | null;
  DATA_INICIO_IBS?: string | null;
  DATA_INICIO_CBS?: string | null;
  DATA_ATUALIZACAO?: string | null;
  DATA_CONSULTA?: string | null;
  ORIGEM_CONSULTA?: string | null;
  STATUS: string;
  MENSAGEM_ERRO?: string | null;
  DADOS_ORIGINAIS?: Record<string, unknown>;
}

export interface ConsultaCnpjDetalhe {
  execucao: ConsultaCnpjExecucao;
  itens: ConsultaCnpjItem[];
  total: number;
  pagina: number;
  limite: number;
}

export interface ConsultaCnpjPlanilha {
  nome_arquivo: string;
  abas: string[];
  aba: string;
  cabecalhos: string[];
  total: number;
  linhas: Array<{
    numero_linha: number;
    dados_originais: Record<string, unknown>;
    colunas_numericas: string[];
  }>;
}

export interface ConsultaCnpjValidacaoFornecedores {
  coluna_seqfornecedor: string;
  resumo: {
    TOTAL_LINHAS: number;
    FORNECEDORES_UNICOS: number;
    PESSOAS_ENCONTRADAS: number;
    PESSOAS_NAO_ENCONTRADAS: number;
    CODIGOS_INVALIDOS: number;
    CNPJS_APTOS: number;
    DOCUMENTOS_INVALIDOS: number;
    CPFS_ENCONTRADOS: number;
  };
  linhas: Array<{
    numero_linha: number;
    seqfornecedor?: number | null;
    cnpj?: string | null;
    cnpj_normalizado?: string | null;
    validacao: string;
    apto: boolean;
    dados_originais: Record<string, unknown>;
    origem_numerica: boolean;
  }>;
}

const request = async <T>(path: string, options?: RequestInit): Promise<T> => {
  const response = await fetch(getBackendUrl(`/consulta-cnpj${path}`), {
    cache: "no-store",
    ...options,
    headers: {
      ...getAuthHeaders(Boolean(options?.body)),
      ...(options?.headers || {}),
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(String(data?.detail || "Não foi possível concluir a operação."));
  }
  return data as T;
};

export const consultaCnpjApi = {
  importarPlanilha: async (arquivo: File, aba?: string) => {
    const form = new FormData();
    form.append("arquivo", arquivo);
    if (aba) form.append("aba", aba);
    const response = await fetch(getBackendUrl("/consulta-cnpj/importar-planilha"), {
      method: "POST",
      headers: getAuthHeaders(false),
      body: form,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(String(data?.detail || "Não foi possível ler a planilha."));
    return data as ConsultaCnpjPlanilha;
  },
  validarFornecedores: (data: { coluna_seqfornecedor: string; linhas: Array<{ numero_linha: number; seqfornecedor: unknown; dados_originais: Record<string, unknown> }> }) => request<ConsultaCnpjValidacaoFornecedores>("/validar-fornecedores", { method: "POST", body: JSON.stringify(data) }),
  listarConfiguracoes: () => request<ConsultaCnpjConfig[]>("/configuracoes"),
  criarConfiguracao: (data: Record<string, unknown>) => request<{ success: boolean; id_config: number }>("/configuracoes", { method: "POST", body: JSON.stringify(data) }),
  editarConfiguracao: (id: number, data: Record<string, unknown>) => request<{ success: boolean }>(`/configuracoes/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  excluirConfiguracao: (id: number) => request<{ success: boolean }>(`/configuracoes/${id}`, { method: "DELETE" }),
  testarConfiguracao: (id: number) => request<{ success: boolean; message: string }>(`/configuracoes/${id}/testar`, { method: "POST" }),
  criarExecucao: (data: Record<string, unknown>) => request<{ success: boolean; id_execucao: number; registros: number; empresas_unicas: number }>("/execucoes", { method: "POST", body: JSON.stringify(data) }),
  listarExecucoes: () => request<ConsultaCnpjExecucao[]>("/execucoes"),
  detalharExecucao: (id: number, params?: { status?: string; pesquisa?: string; pagina?: number; limite?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.pesquisa) query.set("pesquisa", params.pesquisa);
    if (params?.pagina) query.set("pagina", String(params.pagina));
    if (params?.limite) query.set("limite", String(params.limite));
    return request<ConsultaCnpjDetalhe>(`/execucoes/${id}?${query.toString()}`);
  },
  acaoExecucao: (id: number, acao: "PAUSAR" | "CONTINUAR" | "CANCELAR" | "FINALIZAR_PENDENTES", idConfig?: number) => request<{ success: boolean }>(`/execucoes/${id}/acao`, { method: "POST", body: JSON.stringify({ acao, id_config: idConfig }) }),
};

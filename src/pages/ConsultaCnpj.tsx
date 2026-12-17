import { useCallback, useEffect, useMemo, useState } from "react";
import ExcelJS from "exceljs";
import {
  AlertTriangle,
  ClipboardPaste,
  Download,
  FileSearch,
  FileSpreadsheet,
  History,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Square,
  TestTube2,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  consultaCnpjApi,
  type ConsultaCnpjConfig,
  type ConsultaCnpjDetalhe,
  type ConsultaCnpjExecucao,
  type ConsultaCnpjItem,
  type ConsultaCnpjValidacaoFornecedores,
} from "@/services/consulta-cnpj";

type LinhaImportada = {
  numero_linha: number;
  cnpj: unknown;
  dados_originais: Record<string, unknown>;
  colunas_numericas?: string[];
  origem_numerica?: boolean;
};

const formatarNumero = (valor: unknown) => Number(valor || 0).toLocaleString("pt-BR");
const formatarData = (valor?: string | null) => valor ? new Date(valor).toLocaleString("pt-BR") : "—";
const execucaoAtiva = (status?: string) => ["AGUARDANDO", "PROCESSANDO", "PAUSADO", "FRANQUIA_ESGOTADA"].includes(String(status));
const normalizarSeqFornecedor = (valor: unknown) => {
  const texto = String(valor ?? "").trim().replace(/\.0$/, "");
  return /^\d+$/.test(texto) && Number(texto) > 0 ? texto : "";
};

const regimeClasse = (codigo?: string | null) => {
  if (codigo === "SIMPLES_NACIONAL_HYBRID") return "border-violet-200 bg-violet-50 text-violet-800";
  if (codigo === "SIMPLES_NACIONAL") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (codigo === "SIMPLES_NACIONAL_SIMEI") return "border-sky-200 bg-sky-50 text-sky-800";
  if (codigo?.includes("PROFIT")) return "border-amber-200 bg-amber-50 text-amber-900";
  return "border-slate-200 bg-slate-50 text-slate-700";
};

function Indicador({ titulo, valor, destaque }: { titulo: string; valor: number; destaque?: "blue" | "green" | "violet" | "red" }) {
  const classes = destaque === "green" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : destaque === "violet" ? "border-violet-200 bg-violet-50 text-violet-800" : destaque === "red" ? "border-red-200 bg-red-50 text-red-800" : "border-[#B9CCDC] bg-white text-[#173D6E]";
  return <div className={`rounded-xl border p-3 shadow-sm ${classes}`}><span className="block text-[10px] font-black uppercase tracking-[0.08em] opacity-70">{titulo}</span><strong className="mt-1 block text-2xl font-black">{formatarNumero(valor)}</strong></div>;
}

function EtapasConsulta({ etapa }: { etapa: number }) {
  const etapas = ["Planilha", "Pessoas e CNPJs", "Consulta na API", "Resultado"];
  return (
    <div className="grid gap-2 rounded-xl border border-[#B9CCDC] bg-white p-3 shadow-sm sm:grid-cols-4">
      {etapas.map((titulo, indice) => {
        const numero = indice + 1;
        const ativa = numero === etapa;
        const concluida = numero < etapa;
        return (
          <div key={titulo} className={`flex items-center gap-3 rounded-lg px-3 py-2 ${ativa ? "bg-[#173D6E] text-white" : concluida ? "bg-[#E6F3EE] text-[#14634C]" : "bg-[#F2F6F9] text-[#607A96]"}`}>
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black ${ativa ? "bg-white text-[#173D6E]" : "bg-white"}`}>{numero}</span>
            <span className="text-xs font-black uppercase tracking-wide">{titulo}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function ConsultaCnpj() {
  const [aba, setAba] = useState("consulta");
  const [configs, setConfigs] = useState<ConsultaCnpjConfig[]>([]);
  const [idConfig, setIdConfig] = useState<number>(0);
  const [execucoes, setExecucoes] = useState<ConsultaCnpjExecucao[]>([]);
  const [idExecucao, setIdExecucao] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<ConsultaCnpjDetalhe | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [processandoArquivo, setProcessandoArquivo] = useState(false);
  const [arquivoImportado, setArquivoImportado] = useState<File | null>(null);
  const [abasArquivo, setAbasArquivo] = useState<string[]>([]);
  const [nomeArquivo, setNomeArquivo] = useState("Entrada manual");
  const [nomeAba, setNomeAba] = useState("");
  const [colunaCnpj, setColunaCnpj] = useState("");
  const [colunaFornecedor, setColunaFornecedor] = useState("");
  const [origemEntrada, setOrigemEntrada] = useState<"CNPJ" | "FORNECEDOR">("CNPJ");
  const [cabecalhos, setCabecalhos] = useState<string[]>([]);
  const [linhasPlanilha, setLinhasPlanilha] = useState<LinhaImportada[]>([]);
  const [linhas, setLinhas] = useState<LinhaImportada[]>([]);
  const [validacaoFornecedores, setValidacaoFornecedores] = useState<ConsultaCnpjValidacaoFornecedores | null>(null);
  const [validandoFornecedores, setValidandoFornecedores] = useState(false);
  const [modoEntrada, setModoEntrada] = useState<"arquivo" | "colar">("arquivo");
  const [textoManual, setTextoManual] = useState("");
  const [atualizarCache, setAtualizarCache] = useState(false);
  const [pesquisa, setPesquisa] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [configAberta, setConfigAberta] = useState(false);
  const [limiteAberto, setLimiteAberto] = useState(false);
  const [configRetomada, setConfigRetomada] = useState<number>(0);
  const [configEditando, setConfigEditando] = useState<ConsultaCnpjConfig | null>(null);
  const [formConfig, setFormConfig] = useState({ nome: "", organizacao: "", token: "", limite_mensal: 1000, consumo_externo: 0, cache_dias: 7, padrao: false, ativo: true });

  const configSelecionada = configs.find((item) => item.ID_CONFIG === idConfig);
  const execucao = detalhe?.execucao;
  const progresso = execucao?.EMPRESAS_UNICAS ? Math.min(100, Math.round(((Number(execucao.CONSULTADOS) + Number(execucao.ERROS)) / Number(execucao.TOTAL_REGISTROS || 1)) * 100)) : 0;
  const entradaPorFornecedor = modoEntrada === "arquivo" && origemEntrada === "FORNECEDOR";
  const etapaAtual = execucao ? (execucaoAtiva(execucao.STATUS) ? 3 : 4) : entradaPorFornecedor && validacaoFornecedores ? 2 : 1;

  const carregarConfigs = useCallback(async () => {
    try {
      const dados = await consultaCnpjApi.listarConfiguracoes();
      setConfigs(dados);
      setIdConfig((atual) => atual || dados.find((item) => item.PADRAO === "S" && item.ATIVO === "S")?.ID_CONFIG || dados.find((item) => item.ATIVO === "S")?.ID_CONFIG || 0);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar as configurações.");
    }
  }, []);

  const carregarHistorico = useCallback(async () => {
    try {
      const dados = await consultaCnpjApi.listarExecucoes();
      setExecucoes(dados);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar o histórico.");
    }
  }, []);

  const carregarDetalhe = useCallback(async (id: number) => {
    try {
      const dados = await consultaCnpjApi.detalharExecucao(id, { pesquisa: pesquisa || undefined, status: filtroStatus || undefined, limite: 500 });
      setDetalhe(dados);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar a execução.");
    }
  }, [filtroStatus, pesquisa]);

  useEffect(() => { void carregarConfigs(); void carregarHistorico(); }, [carregarConfigs, carregarHistorico]);
  useEffect(() => { if (idExecucao) void carregarDetalhe(idExecucao); }, [idExecucao, carregarDetalhe]);
  useEffect(() => {
    if (!idExecucao || !execucaoAtiva(detalhe?.execucao.STATUS)) return;
    const timer = window.setInterval(() => { void carregarDetalhe(idExecucao); void carregarHistorico(); void carregarConfigs(); }, 1800);
    return () => window.clearInterval(timer);
  }, [idExecucao, detalhe?.execucao.STATUS, carregarDetalhe, carregarHistorico, carregarConfigs]);

  useEffect(() => {
    if (detalhe?.execucao.STATUS !== "FRANQUIA_ESGOTADA") return;
    const alternativa = configs.find((item) => item.ATIVO === "S" && item.ID_CONFIG !== detalhe.execucao.ID_CONFIG && Number(item.SALDO_ESTIMADO) > 0);
    setConfigRetomada(alternativa?.ID_CONFIG || 0);
    setLimiteAberto(true);
  }, [configs, detalhe?.execucao.ID_CONFIG, detalhe?.execucao.STATUS]);

  const validarLinhasFornecedores = useCallback(async (linhasOriginais: LinhaImportada[], coluna: string) => {
    const vistos = new Set<string>();
    const unicas = linhasOriginais.filter((linha) => {
      const chave = normalizarSeqFornecedor(linha.dados_originais[coluna]);
      if (!chave || vistos.has(chave)) return !chave;
      vistos.add(chave);
      return true;
    });
    setValidandoFornecedores(true);
    setValidacaoFornecedores(null);
    try {
      const resultado = await consultaCnpjApi.validarFornecedores({
        coluna_seqfornecedor: coluna,
        linhas: unicas.map((linha) => ({
          numero_linha: linha.numero_linha,
          seqfornecedor: linha.dados_originais[coluna],
          dados_originais: linha.dados_originais,
        })),
      });
      setValidacaoFornecedores(resultado);
      setLinhas(resultado.linhas.map((linha) => ({
        numero_linha: linha.numero_linha,
        cnpj: linha.cnpj,
        dados_originais: linha.dados_originais,
        origem_numerica: false,
      })));
      if (resultado.resumo.CNPJS_APTOS) {
        toast.success(`${formatarNumero(resultado.resumo.CNPJS_APTOS)} fornecedor(es) aptos para consultar.`);
      }
    } catch (error) {
      setLinhas([]);
      toast.error(error instanceof Error ? error.message : "Não foi possível validar os fornecedores na BBV_PESSOAS.");
    } finally {
      setValidandoFornecedores(false);
    }
  }, []);

  const prepararAba = useCallback(async (arquivo: File, abaEscolhida?: string) => {
    let planilha = await consultaCnpjApi.importarPlanilha(arquivo, abaEscolhida);
    if (!abaEscolhida) {
      const abaFornecedores = planilha.abas.find((nome) => /fornecedor/i.test(nome))
        || planilha.abas.find((nome) => /^planilha\d*$/i.test(nome));
      if (abaFornecedores && abaFornecedores !== planilha.aba) {
        const candidata = await consultaCnpjApi.importarPlanilha(arquivo, abaFornecedores);
        if (candidata.cabecalhos.some((header) => /SEQ_?FORNECEDOR|SEQ_?PESSOA/i.test(header))) planilha = candidata;
      }
    }
    const sugestaoCnpj = planilha.cabecalhos.find((header) => /(^|\b)(CNPJ|CGC|DOCUMENTO)(\b|$)/i.test(header)) || "";
    const sugestaoFornecedor = planilha.cabecalhos.find((header) => /SEQ_?FORNECEDOR|SEQ_?PESSOA/i.test(header)) || "";
    const origem: "CNPJ" | "FORNECEDOR" = sugestaoFornecedor && !sugestaoCnpj ? "FORNECEDOR" : "CNPJ";
    const linhasOriginais = planilha.linhas.map((linha) => ({ ...linha, cnpj: sugestaoCnpj ? linha.dados_originais[sugestaoCnpj] : null }));
    setNomeArquivo(planilha.nome_arquivo);
    setAbasArquivo(planilha.abas);
    setNomeAba(planilha.aba);
    setCabecalhos(planilha.cabecalhos);
    setLinhasPlanilha(linhasOriginais);
    setColunaCnpj(sugestaoCnpj);
    setColunaFornecedor(sugestaoFornecedor);
    setOrigemEntrada(origem);
    setValidacaoFornecedores(null);
    if (origem === "FORNECEDOR" && sugestaoFornecedor) {
      await validarLinhasFornecedores(linhasOriginais, sugestaoFornecedor);
    } else {
      setLinhas(linhasOriginais.map((linha) => ({
        ...linha,
        cnpj: linha.dados_originais[sugestaoCnpj],
        origem_numerica: linha.colunas_numericas?.includes(sugestaoCnpj) || false,
      })));
    }
  }, [validarLinhasFornecedores]);

  const importarArquivo = async (arquivo?: File) => {
    if (!arquivo) return;
    if (!/\.(xlsx|xls|csv)$/i.test(arquivo.name)) {
      toast.error("Selecione um arquivo XLSX, XLS ou CSV.");
      return;
    }
    setProcessandoArquivo(true);
    try {
      setArquivoImportado(arquivo);
      await prepararAba(arquivo);
      setModoEntrada("arquivo");
      toast.success("Planilha lida. Confira a etapa de validação antes de consultar a API.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler a planilha.");
    } finally {
      setProcessandoArquivo(false);
    }
  };

  useEffect(() => {
    if (!colunaCnpj || modoEntrada !== "arquivo" || origemEntrada !== "CNPJ") return;
    setLinhas(linhasPlanilha.map((linha) => ({
      ...linha,
      cnpj: linha.dados_originais[colunaCnpj],
      origem_numerica: linha.colunas_numericas?.includes(colunaCnpj) || false,
    })));
  }, [colunaCnpj, modoEntrada, origemEntrada, linhasPlanilha]);

  const linhasManuais = useMemo<LinhaImportada[]>(() => textoManual.split(/[\n,;\t]+/).map((item) => item.trim()).filter(Boolean).map((cnpj, indice) => ({ numero_linha: indice + 1, cnpj, dados_originais: { CNPJ: cnpj } })), [textoManual]);
  const linhasAtuais = modoEntrada === "colar" ? linhasManuais : linhas;
  const resumoEntrada = useMemo(() => {
    const validosAparentes = linhasAtuais.map((item) => String(item.cnpj || "").replace(/\D/g, "")).filter((valor) => valor.length === 14);
    return { registros: linhasAtuais.length, empresas: new Set(validosAparentes.map((valor) => valor.slice(0, 8))).size, revisar: linhasAtuais.length - validosAparentes.length };
  }, [linhasAtuais]);

  const iniciar = async () => {
    if (!idConfig) return toast.error("Cadastre ou selecione uma conta da CNPJá.");
    if (!linhasAtuais.length) return toast.error("Importe uma planilha ou cole CNPJs.");
    if (modoEntrada === "arquivo" && origemEntrada === "FORNECEDOR" && !validacaoFornecedores) return toast.error("Aguarde a validação dos fornecedores.");
    if (modoEntrada === "arquivo" && origemEntrada === "FORNECEDOR" && !validacaoFornecedores?.resumo.CNPJS_APTOS) return toast.error("Nenhum fornecedor possui CNPJ apto para consulta.");
    setCarregando(true);
    try {
      const resposta = await consultaCnpjApi.criarExecucao({
        id_config: idConfig,
        nome_arquivo: modoEntrada === "colar" ? "Entrada manual" : nomeArquivo,
        nome_aba: modoEntrada === "colar" ? null : nomeAba,
        coluna_cnpj: modoEntrada === "colar" ? "CNPJ" : origemEntrada === "FORNECEDOR" ? "CNPJ_CPF_BBV" : colunaCnpj,
        colunas_originais: modoEntrada === "colar" ? ["CNPJ"] : cabecalhos,
        linhas: linhasAtuais,
        atualizar_cache: atualizarCache,
      });
      setIdExecucao(resposta.id_execucao);
      toast.success(`Consulta #${resposta.id_execucao} colocada na fila.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível iniciar a consulta.");
    } finally {
      setCarregando(false);
    }
  };

  const executarAcao = async (acao: "PAUSAR" | "CONTINUAR" | "CANCELAR" | "FINALIZAR_PENDENTES", idConfigAcao?: number) => {
    if (!idExecucao) return;
    try {
      await consultaCnpjApi.acaoExecucao(idExecucao, acao, acao === "CONTINUAR" ? (idConfigAcao || idConfig) : undefined);
      toast.success(acao === "PAUSAR" ? "Execução pausada." : acao === "CANCELAR" ? "Execução cancelada." : acao === "FINALIZAR_PENDENTES" ? "Análise finalizada; os não consultados foram mantidos no relatório." : "Execução retomada.");
      setLimiteAberto(false);
      await carregarDetalhe(idExecucao);
      await carregarHistorico();
      await carregarConfigs();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ação não concluída.");
    }
  };

  const salvarConfig = async () => {
    try {
      if (configEditando) {
        await consultaCnpjApi.editarConfiguracao(configEditando.ID_CONFIG, { ...formConfig, token: formConfig.token || undefined });
      } else {
        await consultaCnpjApi.criarConfiguracao(formConfig);
      }
      setConfigAberta(false);
      setConfigEditando(null);
      await carregarConfigs();
      toast.success("Configuração salva.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    }
  };

  const abrirConfig = (config?: ConsultaCnpjConfig) => {
    setConfigEditando(config || null);
    setFormConfig(config ? { nome: config.NOME, organizacao: config.ORGANIZACAO, token: "", limite_mensal: Number(config.LIMITE_MENSAL), consumo_externo: Number(config.CONSUMO_EXTERNO), cache_dias: Number(config.CACHE_DIAS), padrao: config.PADRAO === "S", ativo: config.ATIVO === "S" } : { nome: "", organizacao: "", token: "", limite_mensal: 1000, consumo_externo: 0, cache_dias: 7, padrao: !configs.length, ativo: true });
    setConfigAberta(true);
  };

  const exportar = async (id: number, filtro?: (item: ConsultaCnpjItem) => boolean) => {
    try {
      const dados = await consultaCnpjApi.detalharExecucao(id, { limite: 50000 });
      const itens = filtro ? dados.itens.filter(filtro) : dados.itens;
      const livro = new ExcelJS.Workbook();
      const colunasOriginais = Array.from(new Set(itens.flatMap((item) => Object.keys(item.DADOS_ORIGINAIS || {}))));
      const colunasNovas = ["CNPJ_NORMALIZADO", "RAIZ_CNPJ", "RAZAO_SOCIAL_CONSULTADA", "CODIGO_REGIME_TRIBUTARIO", "REGIME_TRIBUTARIO", "SIMPLES_HIBRIDO", "DATA_INICIO_SIMPLES", "DATA_INICIO_IBS_REGULAR", "DATA_INICIO_CBS_REGULAR", "DATA_ATUALIZACAO_TRIBUTARIA", "DATA_CONSULTA", "ORIGEM_CONSULTA", "STATUS_CONSULTA", "MENSAGEM_ERRO"];
      const adicionarAba = (nome: string, registros: ConsultaCnpjItem[]) => {
        const abaExcel = livro.addWorksheet(nome.slice(0, 31));
        abaExcel.addRow([...colunasOriginais, ...colunasNovas]);
        registros.forEach((item) => abaExcel.addRow([
          ...colunasOriginais.map((coluna) => String(item.DADOS_ORIGINAIS?.[coluna] ?? "")),
          item.CNPJ_NORMALIZADO || "", item.RAIZ_CNPJ || "", item.RAZAO_SOCIAL || "", item.CODIGO_REGIME || "", item.REGIME_TRIBUTARIO || "", item.SIMPLES_HIBRIDO || "", item.DATA_INICIO_SIMPLES || "", item.DATA_INICIO_IBS || "", item.DATA_INICIO_CBS || "", item.DATA_ATUALIZACAO || "", item.DATA_CONSULTA || "", item.ORIGEM_CONSULTA || "", item.STATUS, item.MENSAGEM_ERRO || "",
        ]));
        abaExcel.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
        abaExcel.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173D6E" } };
        abaExcel.views = [{ state: "frozen", ySplit: 1 }];
        abaExcel.columns.forEach((coluna) => { coluna.width = Math.min(45, Math.max(14, ...(coluna.values || []).slice(1, 100).map((valor) => String(valor || "").length + 2))); });
      };
      adicionarAba("Resultado completo", itens);
      adicionarAba("Simples Híbrido", itens.filter((item) => item.CODIGO_REGIME === "SIMPLES_NACIONAL_HYBRID"));
      adicionarAba("Pendentes", itens.filter((item) => ["PENDENTE", "PROCESSANDO", "LIMITE_FRANQUIA"].includes(item.STATUS)));
      adicionarAba("Erros e inválidos", itens.filter((item) => ["ERRO", "INVALIDO"].includes(item.STATUS)));
      const resumo = livro.addWorksheet("Resumo");
      [["Indicador", "Quantidade"], ["Registros", itens.length], ["Consultados", itens.filter((i) => i.STATUS === "CONCLUIDO").length], ["Simples Híbrido", itens.filter((i) => i.CODIGO_REGIME === "SIMPLES_NACIONAL_HYBRID").length], ["Pendentes", itens.filter((i) => ["PENDENTE", "PROCESSANDO", "LIMITE_FRANQUIA"].includes(i.STATUS)).length], ["Erros e inválidos", itens.filter((i) => ["ERRO", "INVALIDO"].includes(i.STATUS)).length]].forEach((row) => resumo.addRow(row));
      const buffer = await livro.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a"); link.href = url; link.download = `consulta-cnpj-${id}.xlsx`; link.click(); URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível exportar.");
    }
  };

  const copiarPendentes = async (id: number) => {
    try {
      const dados = await consultaCnpjApi.detalharExecucao(id, { limite: 100000 });
      const documentos = dados.itens
        .filter((item) => ["PENDENTE", "PROCESSANDO", "LIMITE_FRANQUIA", "ERRO"].includes(item.STATUS))
        .map((item) => item.CNPJ_NORMALIZADO || item.CNPJ_ORIGINAL)
        .filter(Boolean);
      await navigator.clipboard.writeText(documents.join("\n"));
      toast.success(`${documentos.length} CNPJ(s) pendente(s) copiado(s).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível copiar os pendentes.");
    }
  };

  return (
    <div className="min-h-full bg-[#F2F6F9] p-4 text-[#173D6E] md:p-6">
      <div className="mx-auto max-w-[1560px] space-y-5">
        <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-[#E3EDF5] p-3"><FileSearch className="h-7 w-7" /></div><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#607A96]">Controladoria · Regime tributário</p><h1 className="text-3xl font-black tracking-tight">Consulta CNPJ</h1><p className="text-sm font-medium text-[#607A96]">Consulta em lote de regimes tributários de empresas.</p></div></div>
          {configSelecionada && <div className="rounded-xl border border-[#B9CCDC] bg-white px-4 py-3 text-right shadow-sm"><span className="block text-[10px] font-black uppercase tracking-wide text-[#607A96]">Conta selecionada</span><strong>{configSelecionada.NOME}</strong><span className="ml-3 rounded-full bg-[#E7F0F7] px-2 py-1 text-xs font-black">Saldo estimado {formatarNumero(configSelecionada.SALDO_ESTIMADO)}</span></div>}
        </header>

        {execucao && Number(execucao.PENDENTES) > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => void copiarPendentes(execucao.ID_EXECUCAO)}>
              <ClipboardPaste className="mr-2 h-4 w-4" />Copiar CNPJs pendentes
            </Button>
            <Button variant="outline" onClick={() => void exportar(execucao.ID_EXECUCAO, (item) => ["PENDENTE", "PROCESSANDO", "LIMITE_FRANQUIA", "ERRO"].includes(item.STATUS))}>
              <Download className="mr-2 h-4 w-4" />Exportar pendentes
            </Button>
          </div>
        )}
        {execucao && !execucaoAtiva(execucao.STATUS) && (
          <div className="flex justify-end">
            <Button className="bg-[#173D6E]" onClick={() => { setIdExecucao(null); setDetalhe(null); }}>
              <Plus className="mr-2 h-4 w-4" />Nova consulta
            </Button>
          </div>
        )}

        <Tabs value={aba} onValueChange={setAba}>
          <TabsList className="grid h-auto w-full grid-cols-3 border border-[#B9CCDC] bg-white p-1 md:w-[620px]"><TabsTrigger value="consulta" className="gap-2 font-black"><FileSpreadsheet className="h-4 w-4" />Consulta em lote</TabsTrigger><TabsTrigger value="historico" className="gap-2 font-black"><History className="h-4 w-4" />Histórico</TabsTrigger><TabsTrigger value="config" className="gap-2 font-black"><Settings2 className="h-4 w-4" />Configuração da API</TabsTrigger></TabsList>

          <TabsContent value="consulta" className="space-y-5">
            <EtapasConsulta etapa={etapaAtual} />
            <Card className="border-[#B9CCDC]"><CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-end"><label className="flex-1 space-y-1"><span className="text-[10px] font-black uppercase tracking-wide text-[#607A96]">Conta CNPJá</span><select value={idConfig} onChange={(event) => setIdConfig(Number(event.target.value))} className="h-10 w-full rounded-md border border-[#B9CCDC] bg-white px-3 font-bold"><option value={0}>Selecione uma conta</option>{configs.filter((item) => item.ATIVO === "S").map((item) => <option key={item.ID_CONFIG} value={item.ID_CONFIG}>{item.NOME} · {item.ORGANIZACAO} · saldo {formatarNumero(item.SALDO_ESTIMADO)}</option>)}</select></label><Button variant="outline" className="border-[#B9CCDC] font-black" onClick={() => abrirConfig()}><Plus className="mr-2 h-4 w-4" />Adicionar token</Button></CardContent></Card>

            {!execucaoAtiva(execucao?.STATUS) && !execucao && <Card className="border-[#B9CCDC]"><CardHeader><CardTitle className="text-lg">Preparar consulta</CardTitle></CardHeader><CardContent className="space-y-5"><div className="grid grid-cols-2 gap-2 rounded-xl bg-[#E9F0F6] p-1"><button className={`rounded-lg px-4 py-3 text-sm font-black ${modoEntrada === "arquivo" ? "bg-[#173D6E] text-white" : "text-[#526A80]"}`} onClick={() => setModoEntrada("arquivo")}><UploadCloud className="mr-2 inline h-4 w-4" />Importar planilha</button><button className={`rounded-lg px-4 py-3 text-sm font-black ${modoEntrada === "colar" ? "bg-[#173D6E] text-white" : "text-[#526A80]"}`} onClick={() => setModoEntrada("colar")}><ClipboardPaste className="mr-2 inline h-4 w-4" />Colar CNPJs</button></div>
              {modoEntrada === "arquivo" ? (
                <div className="space-y-4">
                  <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#8EABC3] bg-[#F7FAFC] p-5 text-center hover:bg-[#EDF4F8]">
                    <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => void importarArquivo(event.target.files?.[0])} />
                    <UploadCloud className="mb-2 h-8 w-8" />
                    <strong>{processandoArquivo ? "Lendo arquivo..." : nomeArquivo === "Entrada manual" ? "Selecione ou arraste sua planilha" : nomeArquivo}</strong>
                    <span className="text-xs text-[#607A96]">XLSX, XLS ou CSV</span>
                  </label>
                  {arquivoImportado && (
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="space-y-1">
                        <span className="text-xs font-black">Aba</span>
                        <select value={nomeAba} onChange={(event) => void prepararAba(arquivoImportado, event.target.value)} className="h-10 w-full rounded-md border border-[#B9CCDC] bg-white px-3 font-bold">
                          {abasArquivo.map((nome) => <option key={nome}>{nome}</option>)}
                        </select>
                      </label>
                      {origemEntrada === "FORNECEDOR" ? (
                        <label className="space-y-1">
                          <span className="text-xs font-black">Coluna do código do fornecedor</span>
                          <select value={colunaFornecedor} onChange={(event) => { const coluna = event.target.value; setColunaFornecedor(coluna); void validarLinhasFornecedores(linhasPlanilha, coluna); }} className="h-10 w-full rounded-md border border-[#B9CCDC] bg-white px-3 font-bold">
                            {cabecalhos.map((nome) => <option key={nome}>{nome}</option>)}
                          </select>
                        </label>
                      ) : (
                        <label className="space-y-1">
                          <span className="text-xs font-black">Coluna que contém CNPJ</span>
                          <select value={colunaCnpj} onChange={(event) => setColunaCnpj(event.target.value)} className="h-10 w-full rounded-md border border-[#B9CCDC] bg-white px-3 font-bold">
                            {cabecalhos.map((nome) => <option key={nome}>{nome}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <textarea value={textoManual} onChange={(event) => setTextoManual(event.target.value)} rows={8} placeholder="Cole uma coluna do Excel ou informe CNPJs separados por linha, vírgula ou ponto e vírgula." className="w-full rounded-xl border border-[#B9CCDC] bg-white p-4 font-mono text-sm outline-none focus:ring-2 focus:ring-[#315F88]" />
              )}

              {entradaPorFornecedor && validandoFornecedores && (
                <div className="flex items-center justify-center gap-3 rounded-xl border border-[#9CB7CD] bg-[#EEF4F8] p-6 font-black">
                  <Loader2 className="h-5 w-5 animate-spin" /> Conferindo fornecedores e CNPJs na CONTROLADORIA.BBV_PESSOAS...
                </div>
              )}

              {entradaPorFornecedor && validacaoFornecedores && (
                <div className="space-y-3 rounded-xl border border-[#9CB7CD] bg-[#F8FBFD] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><p className="text-[10px] font-black uppercase tracking-widest text-[#607A96]">Etapa 2 · vínculo interno</p><h3 className="text-lg font-black">Validação dos fornecedores concluída</h3></div>
                    <span className="rounded-full bg-[#173D6E] px-3 py-1 text-xs font-black text-white">{formatarNumero(validacaoFornecedores.resumo.FORNECEDORES_UNICOS)} fornecedor(es) único(s)</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Indicador titulo="Pessoas encontradas" valor={validacaoFornecedores.resumo.PESSOAS_ENCONTRADAS} destaque="blue" />
                    <Indicador titulo="CNPJs aptos" valor={validacaoFornecedores.resumo.CNPJS_APTOS} destaque="green" />
                    <Indicador titulo="Não encontrados" valor={validacaoFornecedores.resumo.PESSOAS_NAO_ENCONTRADAS} destaque={validacaoFornecedores.resumo.PESSOAS_NAO_ENCONTRADAS ? "red" : "green"} />
                    <Indicador titulo="CPF/documento inválido" valor={validacaoFornecedores.resumo.CPFS_ENCONTRADOS + validacaoFornecedores.resumo.DOCUMENTOS_INVALIDOS + validacaoFornecedores.resumo.CODIGOS_INVALIDOS} destaque="red" />
                  </div>
                  <div className="max-h-72 overflow-auto rounded-lg border border-[#D4E0E9] bg-white">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="sticky top-0 bg-[#173D6E] text-white"><tr><th className="p-3">SEQFORNECEDOR</th><th className="p-3">SEQPESSOA</th><th className="p-3">Razão social</th><th className="p-3">CNPJ/CPF</th><th className="p-3">Validação</th></tr></thead>
                      <tbody>{validacaoFornecedores.linhas.map((linha) => <tr key={`${linha.numero_linha}-${linha.seqfornecedor || "invalido"}`} className="border-t"><td className="p-3 font-black">{String(linha.dados_originais.SEQFORNECEDOR || linha.seqfornecedor || "—")}</td><td className="p-3">{String(linha.dados_originais.SEQPESSOA_BBV || "—")}</td><td className="p-3 font-bold">{String(linha.dados_originais.NOMERAZAO_BBV || "—")}</td><td className="p-3 font-mono">{String(linha.dados_originais.CNPJ_CPF_BBV || "—")}</td><td className={`p-3 font-black ${linha.apto ? "text-emerald-700" : "text-red-700"}`}>{linha.validacao}</td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
              )}

              {!entradaPorFornecedor && !!linhasAtuais.length && <><div className="grid gap-3 sm:grid-cols-3"><Indicador titulo="Registros importados" valor={resumoEntrada.registros} /><Indicador titulo="Empresas únicas estimadas" valor={resumoEntrada.empresas} destaque="blue" /><Indicador titulo="Revisar formato" valor={resumoEntrada.revisar} destaque={resumoEntrada.revisar ? "red" : "green"} /></div><div className="overflow-auto rounded-xl border border-[#D4E0E9]"><table className="w-full min-w-[620px] text-left text-xs"><thead className="bg-[#173D6E] text-white"><tr><th className="p-3">Linha</th><th className="p-3">CNPJ</th>{cabecalhos.slice(0, 3).map((item) => <th key={item} className="p-3">{item}</th>)}</tr></thead><tbody>{linhasAtuais.slice(0, 5).map((linha) => <tr key={linha.numero_linha} className="border-t"><td className="p-3 font-bold">{linha.numero_linha}</td><td className="p-3 font-mono font-black">{String(linha.cnpj || "—")}</td>{cabecalhos.slice(0, 3).map((item) => <td key={item} className="max-w-56 truncate p-3">{String(linha.dados_originais[item] ?? "")}</td>)}</tr>)}</tbody></table></div></>}
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={atualizarCache} onChange={(event) => setAtualizarCache(event.target.checked)} className="h-4 w-4 accent-[#173D6E]" />Atualizar todos, mesmo que existam no cache interno</label>
              <div className="flex justify-end"><Button onClick={() => void iniciar()} disabled={carregando || validandoFornecedores || !linhasAtuais.length || !idConfig || (entradaPorFornecedor && !validacaoFornecedores?.resumo.CNPJS_APTOS)} className="bg-[#173D6E] px-8 font-black hover:bg-[#102F53]">{carregando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}Iniciar consulta</Button></div>
            </CardContent></Card>}

            {execucao && <><div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6"><Indicador titulo="Importados" valor={execucao.TOTAL_REGISTROS} /><Indicador titulo="Empresas únicas" valor={execucao.EMPRESAS_UNICAS} /><Indicador titulo="Consultados" valor={execucao.CONSULTADOS} destaque="green" /><Indicador titulo="Pendentes" valor={execucao.PENDENTES} /><Indicador titulo="Simples Puro" valor={execucao.SIMPLES_PURO} destaque="green" /><Indicador titulo="Simples Híbrido" valor={execucao.SIMPLES_HIBRIDO} destaque="violet" /></div><Card className="border-[#B9CCDC]"><CardContent className="space-y-4 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><span className="text-xs font-black uppercase text-[#607A96]">Execução #{execucao.ID_EXECUCAO}</span><h2 className="text-xl font-black">{execucao.NOME_ARQUIVO}</h2><p className="text-sm font-bold text-[#607A96]">{execucao.STATUS.replaceAll("_", " ")} · {progresso}% concluído</p></div><div className="flex flex-wrap gap-2">{["AGUARDANDO", "PROCESSANDO"].includes(execucao.STATUS) && <Button variant="outline" onClick={() => void executarAcao("PAUSAR")}><Pause className="mr-2 h-4 w-4" />Pausar</Button>}{["PAUSADO", "CONCLUIDO_COM_ERROS"].includes(execucao.STATUS) && <Button onClick={() => void executarAcao("CONTINUAR")} className="bg-[#173D6E]"><Play className="mr-2 h-4 w-4" />Continuar pendências</Button>}{execucao.STATUS === "FRANQUIA_ESGOTADA" && <Button onClick={() => setLimiteAberto(true)} className="bg-[#173D6E]"><AlertTriangle className="mr-2 h-4 w-4" />Resolver limite atingido</Button>}{execucaoAtiva(execucao.STATUS) && <Button variant="destructive" onClick={() => void executarAcao("CANCELAR")}><Square className="mr-2 h-4 w-4" />Cancelar</Button>}<Button variant="outline" onClick={() => void exportar(execucao.ID_EXECUCAO)}><Download className="mr-2 h-4 w-4" />Exportar Excel</Button></div></div><div className="h-3 overflow-hidden rounded-full bg-[#DDE7EF]"><div className="h-full rounded-full bg-[#1C527E] transition-all" style={{ width: `${progresso}%` }} /></div>{execucao.MENSAGEM && <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900"><AlertTriangle className="h-5 w-5 shrink-0" />{execucao.MENSAGEM}</div>}</CardContent></Card>
              <Card className="overflow-hidden border-[#B9CCDC]"><div className="flex flex-col gap-3 border-b p-4 md:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-[#607A96]" /><Input value={pesquisa} onChange={(event) => setPesquisa(event.target.value)} placeholder="Pesquisar CNPJ, fornecedor ou razão social" className="pl-9" /></div><select value={filtroStatus} onChange={(event) => setFiltroStatus(event.target.value)} className="h-10 rounded-md border border-[#B9CCDC] bg-white px-3 font-bold"><option value="">Todos os registros</option><option value="CONCLUIDO">Consultados</option><option value="PENDENTE">Pendentes</option><option value="INVALIDO">Inválidos</option><option value="ERRO">Erros</option><option value="LIMITE_FRANQUIA">Não consultados por limite</option></select><Button variant="outline" onClick={() => idExecucao && void carregarDetalhe(idExecucao)}><RefreshCw className="h-4 w-4" /></Button></div><div className="max-h-[58vh] overflow-auto"><table className="w-full min-w-[1250px] text-left text-sm"><thead className="sticky top-0 bg-[#173D6E] text-xs uppercase text-white"><tr><th className="p-3">Cód. pessoa</th><th className="p-3">CNPJ</th><th className="p-3">Razão social</th><th className="p-3">Vínculo interno</th><th className="p-3">Regime</th><th className="p-3">Híbrido?</th><th className="p-3">Atualização</th><th className="p-3">Status</th></tr></thead><tbody>{detalhe.itens.map((item) => <tr key={item.ID_ITEM} className="border-t hover:bg-[#F1F6FA]"><td className="p-3 font-black">{String(item.DADOS_ORIGINAIS?.SEQFORNECEDOR || item.DADOS_ORIGINAIS?.SEQPESSOA_BBV || "—")}</td><td className="p-3 font-mono font-black">{item.CNPJ_NORMALIZADO || item.CNPJ_ORIGINAL || String(item.DADOS_ORIGINAIS?.CNPJ_CPF_BBV || "—")}</td><td className="p-3 font-bold">{item.RAZAO_SOCIAL || String(item.DADOS_ORIGINAIS?.NOMERAZAO_BBV || "—")}</td><td className="p-3 text-xs font-black">{String(item.DADOS_ORIGINAIS?.VALIDACAO_FORNECEDOR || item.VALIDACAO || "—")}</td><td className="p-3"><span className={`rounded-md border px-2 py-1 text-xs font-black ${regimeClasse(item.CODIGO_REGIME)}`}>{item.REGIME_TRIBUTARIO || "Não identificado"}</span></td><td className="p-3 font-bold">{item.SIMPLES_HIBRIDO || "—"}</td><td className="p-3">{item.DATA_ATUALIZACAO || "—"}</td><td className="p-3"><span className="font-black">{item.STATUS.replaceAll("_", " ")}</span>{item.MENSAGEM_ERRO && <p className="mt-1 max-w-xs text-xs text-red-700">{item.MENSAGEM_ERRO}</p>}</td></tr>)}</tbody></table></div><div className="border-t bg-[#EDF3F7] px-4 py-3 text-xs font-bold text-[#526A80]">{detalhe.total} registro(s). O Excel exportado mantém SEQFORNECEDOR, dados da BBV_PESSOAS, resultado da API e os não consultados.</div></Card></>}
          </TabsContent>

          <TabsContent value="historico"><Card className="border-[#B9CCDC]"><CardHeader className="flex-row items-center justify-between"><CardTitle>Histórico de consultas</CardTitle><Button variant="outline" onClick={() => void carregarHistorico()}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button></CardHeader><CardContent className="overflow-auto p-0"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-[#173D6E] text-xs uppercase text-white"><tr><th className="p-3">Data</th><th className="p-3">Arquivo</th><th className="p-3">Responsável</th><th className="p-3">Conta</th><th className="p-3">Registros</th><th className="p-3">Consultados</th><th className="p-3">Pendentes</th><th className="p-3">Status</th><th className="p-3">Ações</th></tr></thead><tbody>{execucoes.map((item) => <tr key={item.ID_EXECUCAO} className="border-t hover:bg-[#F1F6FA]"><td className="p-3">{formatarData(item.CRIADO_EM)}</td><td className="p-3 font-black">#{item.ID_EXECUCAO} · {item.NOME_ARQUIVO}</td><td className="p-3">{item.USUARIO_NOME || "—"}</td><td className="p-3">{item.CONFIGURACAO_NOME || item.ORGANIZACAO}</td><td className="p-3 font-black">{formatarNumero(item.TOTAL_REGISTROS)}</td><td className="p-3 text-emerald-700">{formatarNumero(item.CONSULTADOS)}</td><td className="p-3">{formatarNumero(item.PENDENTES)}</td><td className="p-3 font-black">{item.STATUS.replaceAll("_", " ")}</td><td className="p-3"><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => { setIdExecucao(item.ID_EXECUCAO); setAba("consulta"); }}>Visualizar</Button><Button size="sm" variant="outline" onClick={() => void exportar(item.ID_EXECUCAO)}><Download className="h-4 w-4" /></Button></div></td></tr>)}</tbody></table></CardContent></Card></TabsContent>

          <TabsContent value="config" className="space-y-4">
            <div className="flex justify-end"><Button onClick={() => abrirConfig()} className="bg-[#173D6E]"><Plus className="mr-2 h-4 w-4" />Adicionar token</Button></div>
            <div className="grid gap-4 lg:grid-cols-2">
              {configs.map((item) => <Card key={item.ID_CONFIG} className={`border-[#B9CCDC] ${item.PADRAO === "S" ? "ring-2 ring-[#315F88]" : ""}`}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between"><div><span className="text-[10px] font-black uppercase tracking-wide text-[#607A96]">{item.ORGANIZACAO}</span><h3 className="text-lg font-black">{item.NOME}</h3><p className="font-mono text-sm text-[#607A96]">{item.TOKEN_MASCARA}</p></div><span className={`rounded-full px-2 py-1 text-xs font-black ${item.ATIVO === "S" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>{item.ATIVO === "S" ? "Ativo" : "Inativo"}</span></div>
                  <div className="grid grid-cols-3 gap-2"><div className="rounded-lg bg-[#EDF3F7] p-3"><span className="text-[9px] font-black uppercase">Franquia</span><strong className="block text-lg">{formatarNumero(item.LIMITE_MENSAL)}</strong></div><div className="rounded-lg bg-[#EDF3F7] p-3"><span className="text-[9px] font-black uppercase">Consumo local</span><strong className="block text-lg">{formatarNumero(item.CONSUMO_LOCAL)}</strong></div><div className="rounded-lg bg-emerald-50 p-3 text-emerald-800"><span className="text-[9px] font-black uppercase">Saldo estimado</span><strong className="block text-lg">{formatarNumero(item.SALDO_ESTIMADO)}</strong></div></div>
                  <p className="text-xs font-medium text-[#607A96]">Cache interno: {item.CACHE_DIAS} dias · Último uso: {formatarData(item.ULTIMA_UTILIZACAO)}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => abrirConfig(item)}>Editar</Button>
                    <Button size="sm" variant="outline" onClick={async () => { try { const r = await consultaCnpjApi.testarConfiguracao(item.ID_CONFIG); toast.success(r.message); } catch (e) { toast.error(e instanceof Error ? e.message : "Teste falhou."); } }}><TestTube2 className="mr-2 h-4 w-4" />Testar</Button>
                    {item.PADRAO !== "S" && <Button size="sm" variant="outline" onClick={async () => { await consultaCnpjApi.editarConfiguracao(item.ID_CONFIG, { padrao: true }); await carregarConfigs(); }}>Definir padrão</Button>}
                    <Button size="sm" variant="outline" className="border-red-200 text-red-700" onClick={async () => { if (!window.confirm(`Excluir a configuração ${item.NOME}?`)) return; try { await consultaCnpjApi.excluirConfiguracao(item.ID_CONFIG); await carregarConfigs(); toast.success("Configuração excluída."); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir."); } }}><Trash2 className="mr-2 h-4 w-4" />Excluir</Button>
                  </div>
                </CardContent>
              </Card>)}
            </div>
            {!configs.length && <div className="rounded-xl border-2 border-dashed border-[#B9CCDC] bg-white p-12 text-center"><KeyRound className="mx-auto mb-3 h-9 w-9" /><h3 className="font-black">Nenhuma conta configurada</h3><p className="text-sm text-[#607A96]">Cadastre o primeiro token da CNPJá para iniciar.</p></div>}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={limiteAberto} onOpenChange={setLimiteAberto}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-xl"><AlertTriangle className="h-6 w-6 text-amber-600" />Limite da API atingido</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <p className="text-sm font-medium text-[#526A80]">Os resultados já obtidos estão salvos. Ainda restam <strong className="text-[#173D6E]">{formatarNumero(execucao?.PENDENTES)}</strong> fornecedor(es) sem consulta externa.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button onClick={() => void executarAcao("FINALIZAR_PENDENTES")} className="rounded-xl border border-[#B9CCDC] bg-white p-4 text-left transition hover:border-[#173D6E] hover:bg-[#F2F6F9]">
                <strong className="block text-base">Finalizar com os dados atuais</strong>
                <span className="mt-1 block text-xs text-[#607A96]">Mantém no Excel quem não foi consultado, com código da pessoa e motivo “limite da API”.</span>
              </button>
              <div className="rounded-xl border border-[#8EABC3] bg-[#F2F6F9] p-4">
                <strong className="block text-base">Continuar com outro token</strong>
                <span className="mt-1 block text-xs text-[#607A96]">Prefira uma conta de outra organização; tokens da mesma organização normalmente compartilham a franquia.</span>
                <select value={configRetomada} onChange={(event) => setConfigRetomada(Number(event.target.value))} className="mt-3 h-10 w-full rounded-md border border-[#B9CCDC] bg-white px-3 text-sm font-bold">
                  <option value={0}>Selecione outra conta</option>
                  {configs.filter((item) => item.ATIVO === "S" && item.ID_CONFIG !== execucao?.ID_CONFIG).map((item) => <option key={item.ID_CONFIG} value={item.ID_CONFIG}>{item.NOME} · {item.ORGANIZACAO} · saldo {formatarNumero(item.SALDO_ESTIMADO)}</option>)}
                </select>
                <Button onClick={() => void executarAcao("CONTINUAR", configRetomada)} disabled={!configRetomada} className="mt-3 w-full bg-[#173D6E]"><Play className="mr-2 h-4 w-4" />Retomar pendências</Button>
              </div>
            </div>
            <div className="flex justify-between border-t pt-3"><Button variant="outline" onClick={() => setLimiteAberto(false)}>Decidir depois</Button><Button variant="outline" onClick={() => { setLimiteAberto(false); abrirConfig(); }}><Plus className="mr-2 h-4 w-4" />Cadastrar outro token</Button></div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={configAberta} onOpenChange={setConfigAberta}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" />{configEditando ? "Editar configuração" : "Adicionar token CNPJá"}</DialogTitle></DialogHeader><div className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 sm:col-span-2"><span className="text-xs font-black">Nome de identificação</span><Input value={formConfig.nome} onChange={(e) => setFormConfig((f) => ({ ...f, nome: e.target.value }))} placeholder="Controladoria — Conta principal" /></label><label className="space-y-1 sm:col-span-2"><span className="text-xs font-black">Organização/conta compartilhada</span><Input value={formConfig.organizacao} onChange={(e) => setFormConfig((f) => ({ ...f, organizacao: e.target.value }))} placeholder="Controladoria" /></label><label className="space-y-1 sm:col-span-2"><span className="text-xs font-black">Token {configEditando && "(deixe vazio para manter)"}</span><Input type="password" value={formConfig.token} onChange={(e) => setFormConfig((f) => ({ ...f, token: e.target.value }))} autoComplete="new-password" /></label><label className="space-y-1"><span className="text-xs font-black">Franquia mensal</span><Input type="number" value={formConfig.limite_mensal} onChange={(e) => setFormConfig((f) => ({ ...f, limite_mensal: Number(e.target.value) }))} /></label><label className="space-y-1"><span className="text-xs font-black">Consumo externo informado</span><Input type="number" value={formConfig.consumo_externo} onChange={(e) => setFormConfig((f) => ({ ...f, consumo_externo: Number(e.target.value) }))} /></label><label className="space-y-1"><span className="text-xs font-black">Validade do cache (dias)</span><Input type="number" value={formConfig.cache_dias} onChange={(e) => setFormConfig((f) => ({ ...f, cache_dias: Number(e.target.value) }))} /></label><div className="space-y-2 pt-5"><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={formConfig.padrao} onChange={(e) => setFormConfig((f) => ({ ...f, padrao: e.target.checked }))} />Token padrão</label><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={formConfig.ativo} onChange={(e) => setFormConfig((f) => ({ ...f, ativo: e.target.checked }))} />Ativo</label></div></div><p className="rounded-lg bg-[#EDF3F7] p-3 text-xs font-medium text-[#526A80]">Tokens da mesma organização compartilham a franquia. O token fica armazenado no banco corporativo e nunca é devolvido ao navegador.</p><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setConfigAberta(false)}>Cancelar</Button><Button onClick={() => void salvarConfig()} disabled={!formConfig.nome || !formConfig.organizacao || (!configEditando && !formConfig.token)} className="bg-[#173D6E]">Salvar configuração</Button></div></DialogContent></Dialog>
    </div>
  );
}

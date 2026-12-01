import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarDays, CheckCircle2, ClipboardCopy, Download, FileText, Loader2, ScanSearch, Search, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { exportarPdfConsultaProjecaoPecas } from "@/lib/projecao-pecas-consulta-pdf";
import {
  consultarProjecaoPecas,
  consultarProjecaoPecasPorDesossa,
  type ProjecaoPecasAnimal,
  type ProjecaoPecasConsultaDesossaResponse,
  type ProjecaoPecasResponse,
} from "@/services/projecao-pecas";

const STORAGE_KEY = "vertice:projecao-pecas:consulta";

type ColunaOrdenacao = "data_abate" | "animal" | "ordem" | "lote" | "data" | "acabamento" | "classe" | "conformacao" | "lesoes";
type DirecaoOrdenacao = "asc" | "desc";

const COLUNAS_TABELA: { titulo: string; coluna: ColunaOrdenacao; centralizado?: boolean }[] = [
  { titulo: "Data de abate", coluna: "data_abate" },
  { titulo: "Sequencial", coluna: "animal" },
  { titulo: "Ordem", coluna: "ordem" },
  { titulo: "Lote", coluna: "lote" },
  { titulo: "Data da avaliação", coluna: "data" },
  { titulo: "Acabamento", coluna: "acabamento" },
  { titulo: "Classe", coluna: "classe" },
  { titulo: "Conformação", coluna: "conformacao" },
  { titulo: "Lesões", coluna: "lesoes", centralizado: true },
];

const comparadorNatural = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

const dataLocalHoje = () => {
  const agora = new Date();
  agora.setMinutes(agora.getMinutes() - agora.getTimezoneOffset());
  return agora.toISOString().slice(0, 10);
};

interface ConsultaPersistida {
  modo: "ABATE" | "DESOSSA";
  dataAbate: string;
  dataDesossa: string;
  ordensSelecionadas: number[];
  periodosSelecionados: string[];
  sequenciaisTexto: string;
  pesquisa: string;
  classe: string;
  resultado: ProjecaoPecasResponse | null;
  rastreioDesossa: ProjecaoPecasConsultaDesossaResponse | null;
}

const estadoInicial = (): ConsultaPersistida => {
  const padrao: ConsultaPersistida = {
    modo: "ABATE",
    dataAbate: "",
    dataDesossa: "",
    ordensSelecionadas: [],
    periodosSelecionados: [],
    sequenciaisTexto: "",
    pesquisa: "",
    classe: "",
    resultado: null,
    rastreioDesossa: null,
  };
  try {
    const salvo = sessionStorage.getItem(STORAGE_KEY);
    if (!salvo) return padrao;
    const dados = JSON.parse(salvo) as Partial<ConsultaPersistida> & { ordem?: string };
    const antigas = dados.ordem && Number(dados.ordem) > 0 ? [Number(dados.ordem)] : [];
    return {
      ...padrao,
      ...dados,
      ordensSelecionadas: Array.isArray(dados.ordensSelecionadas)
        ? dados.ordensSelecionadas.map(Number).filter(Number.isFinite)
        : antigas,
      periodosSelecionados: Array.isArray(dados.periodosSelecionados) ? dados.periodosSelecionados : [],
    };
  } catch {
    return padrao;
  }
};

const extrairSequenciais = (valor: string) => [...new Set(valor.split(/[\s,;]+/).map((item) => Number(item.trim())).filter((item) => Number.isSafeInteger(item) && item > 0))].sort((a, b) => a - b);
const texto = (valor: unknown) => String(valor ?? "").trim();
const formatarData = (valor?: string | null) => {
  if (!valor) return "-";
  const partes = valor.slice(0, 10).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : valor;
};
const chaveAnimal = (animal: ProjecaoPecasAnimal, indice: number) => `${texto(animal.data_abate)}:${texto(animal.lote)}:${texto(animal.animal)}:${texto(animal.data)}:${indice}`;
const chavePeriodo = (nroordem: number, data: string) => `${nroordem}|${data.slice(0, 10)}`;
const valorOrdenacao = (animal: ProjecaoPecasAnimal, coluna: ColunaOrdenacao): string | number => {
  if (coluna === "animal") return Number(animal.animal) || texto(animal.animal);
  if (coluna === "ordem") return [...(animal.ordens_candidatas || [])].sort((a, b) => a - b)[0] || 0;
  if (coluna === "lesoes") return animal.lesoes?.length || 0;
  if (coluna === "data") {
    const correspondencia = texto(animal.data).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
    if (correspondencia) return new Date(Number(correspondencia[3]), Number(correspondencia[2]) - 1, Number(correspondencia[1]), Number(correspondencia[4] || 0), Number(correspondencia[5] || 0)).getTime();
  }
  if (coluna === "lote" && texto(animal.lote) && Number.isFinite(Number(animal.lote))) return Number(animal.lote);
  return texto(animal[coluna as keyof ProjecaoPecasAnimal]);
};
const corClasse = (classe?: string | null) => {
  const valor = texto(classe).toUpperCase();
  if (valor.includes("AUSENTE")) return "border-[#C87279] bg-[#FCEEEF] text-[#8A2E38]";
  if (valor.includes("ESCASS")) return "border-[#C99A4A] bg-[#FFF5DF] text-[#795514]";
  if (valor.includes("MEDIAN")) return "border-[#8AA0B3] bg-[#EEF3F7] text-[#31526F]";
  if (valor.includes("UNIFORM")) return "border-[#4D8C83] bg-[#EAF5F2] text-[#1D5C53]";
  if (valor.includes("ELEVAD") || valor.includes("EXCESS")) return "border-[#6688AF] bg-[#EAF1F8] text-[#173D6E]";
  return "border-[#AFC1D1] bg-[#F3F6F8] text-[#526A80]";
};
const pertenceAsOrdens = (animal: ProjecaoPecasAnimal, ordens: number[]) => ordens.length > 0 && (animal.ordens_candidatas || []).some((ordem) => ordens.includes(Number(ordem)));

export default function ProjecaoPecasConsulta() {
  const [inicial] = useState(estadoInicial);
  const [modo, setModo] = useState<"ABATE" | "DESOSSA">(inicial.modo);
  const [dataAbate, setDataAbate] = useState(inicial.dataAbate);
  const [dataDesossa, setDataDesossa] = useState(inicial.dataDesossa);
  const [ordensSelecionadas, setOrdensSelecionadas] = useState<number[]>(inicial.ordensSelecionadas);
  const [periodosSelecionados, setPeriodosSelecionados] = useState<string[]>(inicial.periodosSelecionados);
  const [sequenciaisTexto, setSequenciaisTexto] = useState(inicial.sequenciaisTexto);
  const [pesquisa, setPesquisa] = useState(inicial.pesquisa);
  const [classe, setClasse] = useState(inicial.classe);
  const [resultado, setResultado] = useState<ProjecaoPecasResponse | null>(inicial.resultado);
  const [rastreioDesossa, setRastreioDesossa] = useState<ProjecaoPecasConsultaDesossaResponse | null>(inicial.rastreioDesossa);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [colunaOrdenacao, setColunaOrdenacao] = useState<ColunaOrdenacao>("data_abate");
  const [direcaoOrdenacao, setDirecaoOrdenacao] = useState<DirecaoOrdenacao>("asc");

  const sequenciais = useMemo(() => extrairSequenciais(sequenciaisTexto), [sequenciaisTexto]);
  const animaisComChave = useMemo(() => (resultado?.animais || []).map((animal, indice) => ({ animal, chave: chaveAnimal(animal, indice) })), [resultado]);
  const animaisDasOrdens = useMemo(() => {
    if (modo !== "DESOSSA") return animaisComChave;
    const porOrdem = animaisComChave.filter(({ animal }) => pertenceAsOrdens(animal, ordensSelecionadas));
    if (!periodosSelecionados.length) return [];
    return porOrdem.filter(({ animal }) => {
      const data = texto(animal.data_abate).slice(0, 10);
      return (animal.ordens_candidatas || []).some((ordem) => periodosSelecionados.includes(chavePeriodo(Number(ordem), data)));
    });
  }, [animaisComChave, modo, ordensSelecionadas, periodosSelecionados]);
  const classes = useMemo(() => [...new Set(animaisDasOrdens.map(({ animal }) => texto(animal.classe)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [animaisDasOrdens]);
  const filtrados = useMemo(() => {
    const termo = pesquisa.trim().toLocaleLowerCase("pt-BR");
    return animaisDasOrdens.filter(({ animal }) => {
      if (classe && texto(animal.classe) !== classe) return false;
      if (!termo) return true;
      return [animal.animal, animal.lote, animal.data, animal.data_abate, animal.acabamento, animal.classe, animal.sexo, animal.sigla_sexo, animal.raca, animal.sigla_raca, animal.denticao, animal.brinco, animal.conformacao, ...(animal.ordens_candidatas || [])].some((valor) => texto(valor).toLocaleLowerCase("pt-BR").includes(termo));
    });
  }, [animaisDasOrdens, classe, pesquisa]);
  const filtradosOrdenados = useMemo(() => filtrados
    .map((item, indice) => ({ ...item, indiceOriginal: indice }))
    .sort((primeiro, segundo) => {
      const valorVisivel = (animal: ProjecaoPecasAnimal) => colunaOrdenacao === "ordem" && modo === "DESOSSA"
        ? [...(animal.ordens_candidatas || [])].filter((ordem) => periodosSelecionados.includes(chavePeriodo(ordem, texto(animal.data_abate)))).sort((a, b) => a - b)[0] || 0
        : valorOrdenacao(animal, colunaOrdenacao);
      const valorPrimeiro = valorVisivel(primeiro.animal);
      const valorSegundo = valorVisivel(segundo.animal);
      const comparacao = typeof valorPrimeiro === "number" && typeof valorSegundo === "number"
        ? valorPrimeiro - valorSegundo
        : comparadorNatural.compare(texto(valorPrimeiro), texto(valorSegundo));
      return comparacao
        ? comparacao * (direcaoOrdenacao === "asc" ? 1 : -1)
        : primeiro.indiceOriginal - segundo.indiceOriginal;
    })
    .map(({ animal, chave }) => ({ animal, chave })), [colunaOrdenacao, direcaoOrdenacao, filtrados, modo, periodosSelecionados]);
  const ordensSelecionadasDetalhes = useMemo(() => (rastreioDesossa?.ORDENS || []).filter((ordem) => ordensSelecionadas.includes(ordem.NROORDEM)), [ordensSelecionadas, rastreioDesossa]);
  const ordensDosPeriodos = useMemo(() => ordensSelecionadasDetalhes.filter((ordem) => ordem.DATAS_ABATE.some((data) => periodosSelecionados.includes(chavePeriodo(ordem.NROORDEM, data)))), [ordensSelecionadasDetalhes, periodosSelecionados]);
  const resumoOrdensDatas = useMemo(() => ordensSelecionadasDetalhes.flatMap((ordem) => ordem.DATAS_ABATE.map((data) => {
    const animais = animaisComChave.filter(({ animal }) => texto(animal.data_abate).slice(0, 10) === data.slice(0, 10) && animal.ordens_candidatas?.includes(ordem.NROORDEM));
    const nomesClasses = [...new Set(animais.map(({ animal }) => texto(animal.classe) || "Sem classificação"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const porClasse = nomesClasses.map((nome) => ({ nome, quantidade: animais.filter(({ animal }) => (texto(animal.classe) || "Sem classificação") === nome).length }));
    return { ordem, data, quantidade: animais.length, porClasse };
  })), [animaisComChave, ordensSelecionadasDetalhes]);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ modo, dataAbate, dataDesossa, ordensSelecionadas, periodosSelecionados, sequenciaisTexto, pesquisa, classe, resultado, rastreioDesossa }));
  }, [modo, dataAbate, dataDesossa, ordensSelecionadas, periodosSelecionados, sequenciaisTexto, pesquisa, classe, resultado, rastreioDesossa]);
  useEffect(() => { if (classe && !classes.includes(classe)) setClasse(""); }, [classe, classes]);

  const consultarPorAbate = async () => {
    if (!dataAbate) return void toast.warning("Informe a data de abate.");
    if (dataAbate > dataLocalHoje()) return void toast.warning("A data de abate não pode estar no futuro.");
    const dados = await consultarProjecaoPecas(dataAbate, dataAbate, sequenciais.length ? sequenciais : undefined);
    setResultado(dados); setRastreioDesossa(null); setOrdensSelecionadas([]); setPeriodosSelecionados([]); setSelecionados([]); setPesquisa(""); setClasse("");
    toast.success(`${dados.total} animal(is) encontrado(s) na classificação.`);
  };
  const consultarPorDesossa = async () => {
    if (!dataDesossa) return void toast.warning("Informe a data de desossa.");
    const dados = await consultarProjecaoPecasPorDesossa(dataDesossa);
    const datas = dados.DATAS_ABATE.slice().sort();
    const ordensComData = dados.ORDENS.filter((ordem) => ordem.DATAS_ABATE.length > 0);
    const dadosComData = { ...dados, ORDENS: ordensComData };
    setRastreioDesossa(dadosComData);
    setOrdensSelecionadas(ordensComData.map((ordem) => ordem.NROORDEM));
    setPeriodosSelecionados(ordensComData.flatMap((ordem) => ordem.DATAS_ABATE.map((data) => chavePeriodo(ordem.NROORDEM, data))));
    setResultado({ data_inicial: datas[0] || "", data_final: datas[datas.length - 1] || "", nivel: 9, sequenciais_solicitados: dados.ANIMAIS.map((animal) => Number(animal.animal)).filter(Number.isFinite), total: dados.TOTAL_SEQUENCIAS, animais: dados.ANIMAIS });
    setSelecionados([]); setPesquisa(""); setClasse("");
    if (!dados.ORDENS.length) toast.warning("Nenhuma ordem foi encontrada para a data de desossa informada.");
    else if (!ordensComData.length) toast.warning("Foram encontradas ordens de produção, mas nenhuma possui data de abate vinculada.");
    else toast.success(`${ordensComData.length} ordem(ns) com data de abate e ${dados.TOTAL_SEQUENCIAS} sequencial(is) disponível(is) encontrados.`);
    dados.AVISOS.forEach((aviso) => toast.warning(aviso));
  };
  const consultar = async () => {
    setCarregando(true);
    try { if (modo === "DESOSSA") await consultarPorDesossa(); else await consultarPorAbate(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível executar a consulta."); }
    finally { setCarregando(false); }
  };
  const limpar = () => {
    setDataAbate(""); setDataDesossa(""); setOrdensSelecionadas([]); setPeriodosSelecionados([]); setSequenciaisTexto(""); setPesquisa(""); setClasse(""); setResultado(null); setRastreioDesossa(null); setSelecionados([]);
  };
  const chavesPeriodos = resumoOrdensDatas.map((linha) => chavePeriodo(linha.ordem.NROORDEM, linha.data));
  const todosPeriodosSelecionados = chavesPeriodos.length > 0 && chavesPeriodos.every((periodo) => periodosSelecionados.includes(periodo));
  const alternarPeriodo = (periodo: string) => {
    setPeriodosSelecionados((atuais) => atuais.includes(periodo) ? atuais.filter((item) => item !== periodo) : [...atuais, periodo]);
    setSelecionados([]);
  };
  const alternarTodosPeriodos = () => {
    setPeriodosSelecionados(todosPeriodosSelecionados ? [] : chavesPeriodos);
    setSelecionados([]);
  };
  const alternarOrdenacao = (coluna: ColunaOrdenacao) => {
    if (colunaOrdenacao === coluna) setDirecaoOrdenacao((atual) => atual === "asc" ? "desc" : "asc");
    else { setColunaOrdenacao(coluna); setDirecaoOrdenacao("asc"); }
  };
  const chavesVisiveis = filtradosOrdenados.map((item) => item.chave);
  const todosVisiveisSelecionados = chavesVisiveis.length > 0 && chavesVisiveis.every((chave) => selecionados.includes(chave));
  const alternarTodosVisiveis = () => setSelecionados((atuais) => todosVisiveisSelecionados ? atuais.filter((chave) => !chavesVisiveis.includes(chave)) : [...new Set([...atuais, ...chavesVisiveis])]);
  const linhasParaAcao = () => {
    const marcados = filtradosOrdenados.filter((item) => selecionados.includes(item.chave));
    return marcados.length ? marcados : filtradosOrdenados;
  };
  const copiarJson = async () => {
    const linhas = linhasParaAcao().map(({ animal }) => animal); if (!linhas.length) return;
    await navigator.clipboard.writeText(JSON.stringify(linhas, null, 2)); toast.success(`${linhas.length} registro(s) copiado(s) em JSON.`);
  };
  const exportarCsv = () => {
    const linhas = linhasParaAcao().map(({ animal }) => animal); if (!linhas.length) return;
    const colunas = ["data_abate", "animal", "ordens_candidatas", "lote", "data", "acabamento", "classe", "conformacao", "itens_disponiveis", "peso_disponivel"] as const;
    const escapar = (valor: unknown) => `"${texto(valor).replace(/"/g, '""')}"`;
    const csv = [colunas.join(";"), ...linhas.map((animal) => colunas.map((coluna) => escapar(animal[coluna])).join(";"))].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `classificacao-animais-${modo === "DESOSSA" ? dataDesossa : dataAbate}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  const exportarPdf = async () => {
    const linhas = linhasParaAcao().map(({ animal }) => animal); if (!linhas.length) return;
    setGerandoPdf(true);
    try {
      await exportarPdfConsultaProjecaoPecas({
        titulo: "Consulta de classificação animal",
        dataReferencia: modo === "DESOSSA" ? dataDesossa : dataAbate,
        modo,
        ordens: modo === "DESOSSA" ? ordensDosPeriodos : [],
        animais: modo === "DESOSSA" ? linhas.map((animal) => ({
          ...animal,
          ordens_candidatas: animal.ordens_candidatas?.filter((ordem) => periodosSelecionados.includes(chavePeriodo(ordem, texto(animal.data_abate)))),
        })) : linhas,
      });
      toast.success("Relatório PDF gerado com os filtros atuais.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível gerar o PDF."); }
    finally { setGerandoPdf(false); }
  };

  const totalClassificados = animaisDasOrdens.filter(({ animal }) => texto(animal.classe)).length;
  const resumoClasses = classes.map((nome) => ({ nome, quantidade: animaisDasOrdens.filter(({ animal }) => texto(animal.classe) === nome).length }));

  return <div className="min-h-full bg-[#F4F7FA] p-3 sm:p-5 lg:p-7"><div className="mx-auto max-w-[1680px]">
    <header className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#B8CCDC] bg-white text-[#173D6E] shadow-sm"><ScanSearch className="h-5 w-5" /></span><div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#607A96]">PCP - Rastreabilidade</p><h1 className="mt-1 text-2xl font-black tracking-tight text-[#102F53] sm:text-3xl">Consulta de classificação animal</h1><p className="mt-1 text-sm font-medium text-[#667B90]">Consulte por data de abate ou selecione as ordens de produção de uma desossa para conferir os animais disponíveis.</p></div></header>

    <Card className="mt-5 border-[#B8CCDC] bg-white shadow-sm"><CardContent className="space-y-4 p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#C5D3DE] bg-[#EDF2F6] p-1 sm:w-[520px]"><button type="button" onClick={() => setModo("ABATE")} className={`rounded-md px-4 py-2.5 text-xs font-black transition ${modo === "ABATE" ? "bg-[#173D6E] text-white shadow-sm" : "text-[#526A80] hover:bg-white"}`}>Por data de abate</button><button type="button" onClick={() => setModo("DESOSSA")} className={`rounded-md px-4 py-2.5 text-xs font-black transition ${modo === "DESOSSA" ? "bg-[#173D6E] text-white shadow-sm" : "text-[#526A80] hover:bg-white"}`}>Por desossa e ordens</button></div>
      {modo === "ABATE" ? <div className="grid gap-4 lg:grid-cols-[220px_minmax(320px,1fr)_auto] lg:items-end"><label className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Data de abate *</span><Input type="date" max={dataLocalHoje()} value={dataAbate} onChange={(event) => setDataAbate(event.target.value)} className="border-[#B8CCDC] font-bold text-[#173D6E]" /></label><label className="space-y-1.5"><span className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]"><span>Sequenciais específicos</span><span className="normal-case tracking-normal text-[#315F88]">{sequenciais.length ? `${sequenciais.length} informado(s)` : "vazio busca todos"}</span></span><Input value={sequenciaisTexto} onChange={(event) => setSequenciaisTexto(event.target.value.replace(/[^\d,;\s]/g, ""))} placeholder="Ex.: 1, 2, 18, 350" className="border-[#B8CCDC] font-bold text-[#173D6E]" onKeyDown={(event) => { if (event.key === "Enter") consultar(); }} /></label><AcoesConsulta carregando={carregando} onLimpar={limpar} onConsultar={consultar} rotulo="Consultar animais" /></div> : <div className="grid gap-4 lg:grid-cols-[240px_minmax(360px,1fr)_auto] lg:items-end"><label className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Data de desossa *</span><Input type="date" value={dataDesossa} onChange={(event) => setDataDesossa(event.target.value)} className="border-[#B8CCDC] font-bold text-[#173D6E]" /></label><div className="rounded-lg border border-[#B8CCDC] bg-[#EDF3F7] px-3 py-2.5 text-xs font-semibold leading-5 text-[#31526F]">A data localiza apenas as ordens que possuem data de abate vinculada. Use as caixas da tabela abaixo para filtrar um ou vários períodos.</div><AcoesConsulta carregando={carregando} onLimpar={limpar} onConsultar={consultar} rotulo="Buscar períodos" /></div>}
    </CardContent></Card>

    {!resultado ? <Card className="mt-4 border-[#B8CCDC] bg-white shadow-sm"><CardContent className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><CalendarDays className="h-11 w-11 text-[#8AA3B8]" /><p className="mt-3 font-black text-[#173D6E]">Escolha como deseja rastrear os animais</p><p className="mt-1 max-w-xl text-sm text-[#667B90]">Consulte diretamente pela data de abate ou carregue as ordens de uma data de desossa.</p></CardContent></Card> : <section className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Indicador titulo="Animais das ordens" valor={animaisDasOrdens.length} /><Indicador titulo="Com classificação" valor={totalClassificados} destaque /><Indicador titulo="Classificações" valor={classes.length} /><Indicador titulo="Selecionados no relatório" valor={selecionados.length} destaque={selecionados.length > 0} /></div>

      {modo === "DESOSSA" && <Card className="overflow-hidden border-[#B8CCDC] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D5E0E9] bg-[#EDF3F7] px-4 py-3">
          <div><h2 className="font-black text-[#173D6E]">Datas de abate disponíveis por ordem</h2><p className="mt-1 text-xs font-semibold text-[#526A80]">Marque uma ou várias linhas para filtrar toda a tela. Ordens sem data de abate vinculada não aparecem aqui.</p></div>
          <div className="flex items-center gap-2"><span className="rounded-full bg-white px-3 py-1 text-xs font-black text-[#31526F]">{periodosSelecionados.length} de {chavesPeriodos.length} período(s)</span><Button type="button" variant="outline" onClick={alternarTodosPeriodos} disabled={!chavesPeriodos.length} className="border-[#8FA9BE] font-black text-[#173D6E]">{todosPeriodosSelecionados ? "Desmarcar todos" : "Marcar todos"}</Button></div>
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[940px] text-left text-xs"><thead className="bg-[#173D6E] text-white"><tr><th className="w-12 px-3 py-3 text-center"><input type="checkbox" checked={todosPeriodosSelecionados} onChange={alternarTodosPeriodos} aria-label="Selecionar todos os períodos" className="h-4 w-4 accent-[#173D6E]" /></th><th className="px-3 py-3">Ordem</th><th className="px-3 py-3">Nome</th><th className="px-3 py-3">Data de abate</th><th className="px-3 py-3 text-right">Já utilizados</th><th className="px-3 py-3 text-right">Disponíveis</th><th className="px-3 py-3">Quantidade por classificação</th></tr></thead><tbody>
          {resumoOrdensDatas.map((linha) => { const periodo = chavePeriodo(linha.ordem.NROORDEM, linha.data); const marcado = periodosSelecionados.includes(periodo); return <tr key={periodo} onClick={() => alternarPeriodo(periodo)} className={`cursor-pointer border-t border-[#D5E0E9] transition ${marcado ? "bg-[#E4EDF5] hover:bg-[#DCE8F2]" : "hover:bg-[#F4F7FA]"}`}><td className="px-3 py-3 text-center"><input type="checkbox" checked={marcado} onChange={() => alternarPeriodo(periodo)} onClick={(event) => event.stopPropagation()} aria-label={`Filtrar ordem ${linha.ordem.NROORDEM} em ${formatarData(linha.data)}`} className="h-4 w-4 accent-[#173D6E]" /></td><td className="px-3 py-3 font-black text-[#173D6E]">{linha.ordem.NROORDEM}</td><td className="max-w-[320px] px-3 py-3 font-bold text-[#31526F]">{linha.ordem.DESCRICAO || "Sem descrição"}</td><td className="px-3 py-3 font-black text-[#315F88]">{formatarData(linha.data)}</td><td className="px-3 py-3 text-right font-bold text-[#526A80]">{linha.ordem.SEQUENCIAS_JA_UTILIZADAS}</td><td className="px-3 py-3 text-right text-base font-black text-[#173D6E]">{linha.quantidade}</td><td className="px-3 py-3"><div className="flex flex-wrap gap-1.5">{linha.porClasse.map((item) => <span key={item.nome} className={`rounded-md border px-2 py-1 font-black ${corClasse(item.nome)}`}>{item.nome}: {item.quantidade}</span>)}{!linha.porClasse.length && <span className="font-bold text-[#667B90]">Sem classificação</span>}</div></td></tr>; })}
          {!resumoOrdensDatas.length && <tr><td colSpan={7} className="px-4 py-10 text-center font-bold text-[#667B90]">Nenhuma ordem com data de abate vinculada foi encontrada.</td></tr>}
        </tbody></table></div>
      </Card>}

      <Card className="border-[#B8CCDC] bg-white shadow-sm"><CardContent className="flex flex-wrap gap-2 p-4">{resumoClasses.map((item) => <button key={item.nome} type="button" onClick={() => setClasse(classe === item.nome ? "" : item.nome)} className={`rounded-lg border px-3 py-2 text-left transition ${corClasse(item.nome)} ${classe === item.nome ? "ring-2 ring-[#173D6E] ring-offset-2" : "hover:-translate-y-0.5"}`}><span className="block text-xs font-black">{item.nome}</span><span className="text-[10px] font-bold opacity-75">{item.quantidade} animal(is)</span></button>)}{!resumoClasses.length && <p className="text-sm font-bold text-[#667B90]">Nenhuma classificação disponível para as ordens selecionadas.</p>}</CardContent></Card>

      <Card className="overflow-hidden border-[#B8CCDC] bg-white shadow-sm"><div className="flex flex-col gap-3 border-b border-[#D5E0E9] p-4 xl:flex-row xl:items-end xl:justify-between"><div className="grid flex-1 gap-3 sm:grid-cols-[minmax(260px,1fr)_220px]"><label className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Pesquisar no resultado</span><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-[#607A96]" /><Input value={pesquisa} onChange={(event) => setPesquisa(event.target.value)} placeholder="Sequencial, lote, classe, ordem..." className="border-[#B8CCDC] pl-9" /></div></label><label className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Classificação</span><select value={classe} onChange={(event) => setClasse(event.target.value)} className="h-10 w-full rounded-md border border-[#B8CCDC] bg-white px-3 text-sm font-bold text-[#173D6E]"><option value="">Todas as classes</option>{classes.map((item) => <option key={item} value={item}>{item}</option>)}</select></label></div><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={copiarJson} disabled={!filtrados.length} className="border-[#B8CCDC] font-bold"><ClipboardCopy className="mr-2 h-4 w-4" />Copiar JSON</Button><Button type="button" variant="outline" onClick={exportarCsv} disabled={!filtrados.length} className="border-[#B8CCDC] font-bold"><Download className="mr-2 h-4 w-4" />CSV</Button><Button type="button" onClick={() => void exportarPdf()} disabled={!filtrados.length || gerandoPdf} className="bg-[#173D6E] font-black hover:bg-[#102F53]">{gerandoPdf ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}{gerandoPdf ? "Gerando..." : "Relatório PDF"}</Button></div></div>
        <div className="max-h-[64vh] overflow-auto"><table className="w-full min-w-[1180px] border-collapse text-left text-sm leading-relaxed"><thead className="sticky top-0 z-10 bg-[#173D6E] text-white shadow-sm"><tr className="text-xs font-black uppercase tracking-[0.055em]"><th className="w-14 px-4 py-4 text-center"><input type="checkbox" checked={todosVisiveisSelecionados} onChange={alternarTodosVisiveis} aria-label="Selecionar linhas visíveis" className="h-4 w-4 accent-[#173D6E]" /></th>{COLUNAS_TABELA.map((item) => <CabecalhoOrdenavel key={item.coluna} {...item} colunaOrdenacao={colunaOrdenacao} direcaoOrdenacao={direcaoOrdenacao} onOrdenar={alternarOrdenacao} />)}</tr></thead><tbody>{filtradosOrdenados.map(({ animal, chave }) => { const marcado = selecionados.includes(chave); const ordensDoAnimal = animal.ordens_candidatas?.filter((ordem) => modo !== "DESOSSA" || periodosSelecionados.includes(chavePeriodo(ordem, texto(animal.data_abate)))) || []; return <tr key={chave} className={`border-t border-[#D9E3EA] transition ${marcado ? "bg-[#E6EEF5]" : "hover:bg-[#F1F6FA]"}`}><td className="px-4 py-4 text-center"><input type="checkbox" checked={marcado} onChange={() => setSelecionados((atuais) => atuais.includes(chave) ? atuais.filter((item) => item !== chave) : [...atuais, chave])} aria-label={`Selecionar animal ${texto(animal.animal)}`} className="h-4 w-4 accent-[#173D6E]" /></td><td className="whitespace-nowrap px-4 py-4 font-black tracking-wide text-[#315F88]">{formatarData(animal.data_abate)}</td><td className="px-4 py-4 text-base font-black tracking-wide text-[#123F70]">{texto(animal.animal) || "-"}</td><td className="px-4 py-4 font-black tracking-wide text-[#173D6E]">{ordensDoAnimal.length ? ordensDoAnimal.join(", ") : "-"}</td><td className="px-4 py-4 font-black text-[#526A80]">{texto(animal.lote) || "-"}</td><td className="whitespace-nowrap px-4 py-4 font-semibold text-[#304D68]">{texto(animal.data) || "-"}</td><td className="px-4 py-4"><span className="inline-flex min-w-12 justify-center rounded-md bg-[#245A86] px-3 py-1.5 text-sm font-black text-white">{texto(animal.acabamento) || "-"}</span></td><td className="px-4 py-4"><span className={`inline-flex rounded-md border px-3 py-1.5 font-black ${corClasse(animal.classe)}`}>{texto(animal.classe) || "Sem classificação"}</span></td><td className="px-4 py-4 font-bold text-[#304D68]">{texto(animal.conformacao) || "-"}</td><td className="px-4 py-4 text-center font-black text-[#304D68]">{animal.lesoes?.length || 0}</td></tr>; })}{!filtrados.length && <tr><td colSpan={10} className="px-4 py-14 text-center font-bold text-[#667B90]">Nenhum animal corresponde aos períodos e filtros selecionados.</td></tr>}</tbody></table></div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D5E0E9] bg-[#EDF3F7] px-4 py-3 text-xs font-bold text-[#526A80]"><span>{filtrados.length} de {animaisDasOrdens.length} registro(s) visível(is)</span><span>{selecionados.length ? `${selecionados.length} selecionado(s); as exportações usarão somente estes.` : "Sem seleção; as exportações usarão todas as linhas filtradas."}</span></div>
      </Card>
    </section>}
  </div></div>;
}

function AcoesConsulta({ carregando, onLimpar, onConsultar, rotulo }: { carregando: boolean; onLimpar: () => void; onConsultar: () => void; rotulo: string }) {
  return <div className="flex gap-2"><Button type="button" variant="outline" onClick={onLimpar} className="border-[#B8CCDC] font-bold"><X className="mr-2 h-4 w-4" />Limpar</Button><Button type="button" onClick={onConsultar} disabled={carregando} className="min-w-40 bg-[#173D6E] font-black hover:bg-[#102F53]">{carregando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}{carregando ? "Consultando..." : rotulo}</Button></div>;
}

function CabecalhoOrdenavel({ titulo, coluna, centralizado = false, colunaOrdenacao, direcaoOrdenacao, onOrdenar }: { titulo: string; coluna: ColunaOrdenacao; centralizado?: boolean; colunaOrdenacao: ColunaOrdenacao; direcaoOrdenacao: DirecaoOrdenacao; onOrdenar: (coluna: ColunaOrdenacao) => void }) {
  const ativo = colunaOrdenacao === coluna;
  const Icone = !ativo ? ArrowUpDown : direcaoOrdenacao === "asc" ? ArrowUp : ArrowDown;
  return <th className="px-4 py-4" aria-sort={ativo ? (direcaoOrdenacao === "asc" ? "ascending" : "descending") : "none"}><button type="button" onClick={() => onOrdenar(coluna)} className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${centralizado ? "justify-center" : "justify-start"}`} title={`Ordenar por ${titulo}`}><span>{titulo}</span><Icone className={`h-3.5 w-3.5 shrink-0 ${ativo ? "text-white" : "text-[#BFD0DF]"}`} /></button></th>;
}

function Indicador({ titulo, valor, destaque = false }: { titulo: string; valor: number; destaque?: boolean }) {
  return <Card className={`border shadow-sm ${destaque ? "border-[#7FA9C7] bg-[#E7F0F7]" : "border-[#B8CCDC] bg-white"}`}><CardContent className="flex items-center justify-between gap-3 p-4"><div><p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#607A96]">{titulo}</p><p className="mt-1 text-2xl font-black text-[#102F53]">{valor.toLocaleString("pt-BR")}</p></div>{destaque && <CheckCircle2 className="h-6 w-6 text-[#245A86]" />}</CardContent></Card>;
}

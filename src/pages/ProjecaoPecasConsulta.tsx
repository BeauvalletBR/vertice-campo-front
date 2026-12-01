import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Loader2,
  ScanSearch,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  consultarProjecaoPecas,
  consultarProjecaoPecasPorDesossa,
  type ProjecaoPecasAnimal,
  type ProjecaoPecasConsultaDesossaResponse,
  type ProjecaoPecasResponse,
} from "@/services/projecao-pecas";

const STORAGE_KEY = "vertice:projecao-pecas:consulta";

const dataLocalHoje = () => {
  const agora = new Date();
  agora.setMinutes(agora.getMinutes() - agora.getTimezoneOffset());
  return agora.toISOString().slice(0, 10);
};

interface ConsultaPersistida {
  modo: "ABATE" | "DESOSSA";
  dataAbate: string;
  dataDesossa: string;
  ordem: string;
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
    ordem: "",
    sequenciaisTexto: "",
    pesquisa: "",
    classe: "",
    resultado: null,
    rastreioDesossa: null,
  };
  try {
    const salvo = sessionStorage.getItem(STORAGE_KEY);
    return salvo ? { ...padrao, ...JSON.parse(salvo) } : padrao;
  } catch {
    return padrao;
  }
};

const extrairSequenciais = (valor: string) => [
  ...new Set(
    valor
      .split(/[\s,;]+/)
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isSafeInteger(item) && item > 0),
  ),
].sort((a, b) => a - b);

const texto = (valor: unknown) => String(valor ?? "").trim();

const formatarData = (valor?: string | null) => {
  if (!valor) return "-";
  const partes = valor.slice(0, 10).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : valor;
};

const chaveAnimal = (animal: ProjecaoPecasAnimal, indice: number) =>
  `${texto(animal.data_abate)}:${texto(animal.lote)}:${texto(animal.animal)}:${texto(animal.data)}:${indice}`;

const corClasse = (classe?: string | null) => {
  const valor = texto(classe).toUpperCase();
  if (valor.includes("AUSENTE")) return "border-rose-300 bg-rose-100 text-rose-900";
  if (valor.includes("ESCASS")) return "border-amber-300 bg-amber-100 text-amber-950";
  if (valor.includes("MEDIAN")) return "border-fuchsia-300 bg-fuchsia-100 text-fuchsia-950";
  if (valor.includes("UNIFORM")) return "border-cyan-300 bg-cyan-100 text-cyan-950";
  if (valor.includes("ELEVAD") || valor.includes("EXCESS")) return "border-violet-300 bg-violet-100 text-violet-950";
  return "border-slate-300 bg-slate-100 text-slate-700";
};

export default function ProjecaoPecasConsulta() {
  const [inicial] = useState(estadoInicial);
  const [modo, setModo] = useState<"ABATE" | "DESOSSA">(inicial.modo);
  const [dataAbate, setDataAbate] = useState(inicial.dataAbate);
  const [dataDesossa, setDataDesossa] = useState(inicial.dataDesossa);
  const [ordem, setOrdem] = useState(inicial.ordem);
  const [sequenciaisTexto, setSequenciaisTexto] = useState(inicial.sequenciaisTexto);
  const [pesquisa, setPesquisa] = useState(inicial.pesquisa);
  const [classe, setClasse] = useState(inicial.classe);
  const [resultado, setResultado] = useState<ProjecaoPecasResponse | null>(inicial.resultado);
  const [rastreioDesossa, setRastreioDesossa] = useState<ProjecaoPecasConsultaDesossaResponse | null>(inicial.rastreioDesossa);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(false);

  const sequenciais = useMemo(() => extrairSequenciais(sequenciaisTexto), [sequenciaisTexto]);
  const animaisComChave = useMemo(
    () => (resultado?.animais || []).map((animal, indice) => ({ animal, chave: chaveAnimal(animal, indice) })),
    [resultado],
  );
  const classes = useMemo(
    () => [...new Set(animaisComChave.map(({ animal }) => texto(animal.classe)).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "pt-BR")),
    [animaisComChave],
  );
  const filtrados = useMemo(() => {
    const termo = pesquisa.trim().toLocaleLowerCase("pt-BR");
    return animaisComChave.filter(({ animal }) => {
      if (classe && texto(animal.classe) !== classe) return false;
      if (!termo) return true;
      return [
        animal.animal,
        animal.lote,
        animal.data,
        animal.data_abate,
        animal.acabamento,
        animal.classe,
        animal.sexo,
        animal.sigla_sexo,
        animal.raca,
        animal.sigla_raca,
        animal.denticao,
        animal.brinco,
        animal.conformacao,
        ...(animal.ordens_candidatas || []),
      ].some((valor) => texto(valor).toLocaleLowerCase("pt-BR").includes(termo));
    });
  }, [animaisComChave, classe, pesquisa]);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      dataAbate,
      modo,
      dataDesossa,
      ordem,
      sequenciaisTexto,
      pesquisa,
      classe,
      resultado,
      rastreioDesossa,
    }));
  }, [modo, dataAbate, dataDesossa, ordem, sequenciaisTexto, pesquisa, classe, resultado, rastreioDesossa]);

  const consultarPorAbate = async () => {
    if (!dataAbate) {
      toast.warning("Informe a data de abate.");
      return;
    }
    if (dataAbate > dataLocalHoje()) {
      toast.warning("A data de abate não pode estar no futuro.");
      return;
    }
    setCarregando(true);
    try {
      const dados = await consultarProjecaoPecas(
        dataAbate,
        dataAbate,
        sequenciais.length ? sequenciais : undefined,
      );
      setResultado(dados);
      setRastreioDesossa(null);
      setSelecionados([]);
      setPesquisa("");
      setClasse("");
      toast.success(`${dados.total} animal(is) encontrado(s) na classificação.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível consultar os animais.");
    }
  };

  const consultarPorDesossa = async () => {
    if (!dataDesossa) {
      toast.warning("Informe a data de desossa.");
      return;
    }
    const nroordem = ordem ? Number(ordem) : undefined;
    const dados = await consultarProjecaoPecasPorDesossa(dataDesossa, nroordem);
    const datas = dados.DATAS_ABATE.slice().sort();
    setRastreioDesossa(dados);
    setResultado({
      data_inicial: datas[0] || "",
      data_final: datas[datas.length - 1] || "",
      nivel: 9,
      sequenciais_solicitados: dados.ANIMAIS.map((animal) => Number(animal.animal)).filter(Number.isFinite),
      total: dados.TOTAL_SEQUENCIAS,
      animais: dados.ANIMAIS,
    });
    setSelecionados([]);
    setPesquisa("");
    setClasse("");
    if (!dados.ORDENS.length) {
      toast.warning("Nenhuma ordem foi encontrada para a data de desossa informada.");
    } else if (!dados.DATAS_ABATE.length) {
      toast.warning("A ordem foi encontrada, mas ainda não possui data de abate vinculada nas entradas.");
    } else {
      toast.success(`${dados.TOTAL_SEQUENCIAS} sequencial(is) ainda disponível(is) nas datas de abate da ordem.`);
    }
    dados.AVISOS.forEach((aviso) => toast.warning(aviso));
  };

  const consultar = async () => {
    setCarregando(true);
    try {
      if (modo === "DESOSSA") await consultarPorDesossa();
      else await consultarPorAbate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível executar a consulta.");
    } finally {
      setCarregando(false);
    }
  };

  const limpar = () => {
    setDataAbate("");
    setDataDesossa("");
    setOrdem("");
    setSequenciaisTexto("");
    setPesquisa("");
    setClasse("");
    setResultado(null);
    setRastreioDesossa(null);
    setSelecionados([]);
  };

  const chavesVisiveis = filtrados.map((item) => item.chave);
  const todosVisiveisSelecionados = chavesVisiveis.length > 0
    && chavesVisiveis.every((chave) => selecionados.includes(chave));

  const alternarTodosVisiveis = () => {
    setSelecionados((atuais) => todosVisiveisSelecionados
      ? atuais.filter((chave) => !chavesVisiveis.includes(chave))
      : [...new Set([...atuais, ...chavesVisiveis])]);
  };

  const linhasParaAcao = () => {
    const marcados = animaisComChave.filter((item) => selecionados.includes(item.chave));
    return marcados.length ? marcados : filtrados;
  };

  const copiarJson = async () => {
    const linhas = linhasParaAcao().map(({ animal }) => animal);
    if (!linhas.length) return;
    await navigator.clipboard.writeText(JSON.stringify(linhas, null, 2));
    toast.success(`${linhas.length} registro(s) copiado(s) em JSON.`);
  };

  const exportarCsv = () => {
    const linhas = linhasParaAcao().map(({ animal }) => animal);
    if (!linhas.length) return;
    const colunas = ["data_abate", "ordens_candidatas", "lote", "animal", "data", "acabamento", "classe", "sexo", "sigla_sexo", "raca", "sigla_raca", "denticao", "brinco", "conformacao", "itens_disponiveis", "peso_disponivel"] as const;
    const escapar = (valor: unknown) => `"${texto(valor).replace(/"/g, '""')}"`;
    const csv = [
      colunas.join(";"),
      ...linhas.map((animal) => colunas.map((coluna) => escapar(animal[coluna])).join(";")),
    ].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `classificacao-animais-${modo === "DESOSSA" ? dataDesossa : dataAbate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalClassificados = animaisComChave.filter(({ animal }) => texto(animal.classe)).length;
  const resumoClasses = classes.map((nome) => ({
    nome,
    quantidade: animaisComChave.filter(({ animal }) => texto(animal.classe) === nome).length,
  }));

  return (
    <div className="min-h-full bg-[#F4F7FA] p-3 sm:p-5 lg:p-7">
      <div className="mx-auto max-w-[1680px]">
        <header className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#B8CCDC] bg-white text-[#173D6E] shadow-sm">
            <ScanSearch className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#607A96]">PCP · Rastreabilidade</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-[#102F53] sm:text-3xl">Consulta de classificação animal</h1>
            <p className="mt-1 text-sm font-medium text-[#667B90]">Consulte a classificação sequencial por sequencial na data de abate e separe os animais usados nos testes.</p>
          </div>
        </header>

        <Card className="mt-5 border-[#B8CCDC] bg-white shadow-sm">
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#E8EEF3] p-1 sm:w-[520px]">
              <button type="button" onClick={() => setModo("ABATE")} className={`rounded-lg px-4 py-2.5 text-xs font-black transition ${modo === "ABATE" ? "bg-[#173D6E] text-white shadow" : "text-[#526A80] hover:bg-white/70"}`}>Por data de abate</button>
              <button type="button" onClick={() => setModo("DESOSSA")} className={`rounded-lg px-4 py-2.5 text-xs font-black transition ${modo === "DESOSSA" ? "bg-[#173D6E] text-white shadow" : "text-[#526A80] hover:bg-white/70"}`}>Por desossa / ordem</button>
            </div>

            {modo === "ABATE" ? (
              <div className="grid gap-4 lg:grid-cols-[220px_minmax(320px,1fr)_auto] lg:items-end">
                <label className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Data de abate *</span>
                  <Input type="date" max={dataLocalHoje()} value={dataAbate} onChange={(event) => setDataAbate(event.target.value)} className="border-[#B8CCDC] font-bold text-[#173D6E]" />
                </label>
                <label className="space-y-1.5">
                  <span className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">
                    <span>Sequenciais específicos</span>
                    <span className="normal-case tracking-normal text-[#315F88]">{sequenciais.length ? `${sequenciais.length} informado(s)` : "vazio busca todos"}</span>
                  </span>
                  <Input value={sequenciaisTexto} onChange={(event) => setSequenciaisTexto(event.target.value.replace(/[^\d,;\s]/g, ""))} placeholder="Ex.: 1, 2, 18, 350" className="border-[#B8CCDC] font-bold text-[#173D6E]" onKeyDown={(event) => { if (event.key === "Enter") consultar(); }} />
                </label>
                <AcoesConsulta carregando={carregando} onLimpar={limpar} onConsultar={consultar} rotulo="Consultar animais" />
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-[240px_minmax(240px,0.8fr)_minmax(320px,1.3fr)_auto] lg:items-end">
                <label className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Data de desossa *</span>
                  <Input type="date" value={dataDesossa} onChange={(event) => setDataDesossa(event.target.value)} className="border-[#B8CCDC] font-bold text-[#173D6E]" />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Número da ordem</span>
                  <Input inputMode="numeric" value={ordem} onChange={(event) => setOrdem(event.target.value.replace(/\D/g, ""))} placeholder="Opcional: ex. 14747" className="border-[#B8CCDC] font-bold text-[#173D6E]" onKeyDown={(event) => { if (event.key === "Enter") consultar(); }} />
                </label>
                <div className="rounded-lg border border-[#B8A1C9] bg-[#F0EAF5] px-3 py-2.5 text-xs font-semibold leading-5 text-[#624379]">Localiza as datas de abate já vinculadas à ordem e mostra os sequenciais dessas datas que continuam livres no estoque para entrar na desossa.</div>
                <AcoesConsulta carregando={carregando} onLimpar={limpar} onConsultar={consultar} rotulo="Rastrear ordem" />
              </div>
            )}
          </CardContent>
        </Card>

        {!resultado ? (
          <Card className="mt-4 border-[#B8CCDC] bg-white shadow-sm">
            <CardContent className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
              <CalendarDays className="h-11 w-11 text-[#8AA3B8]" />
              <p className="mt-3 font-black text-[#173D6E]">Escolha como deseja rastrear os animais</p>
              <p className="mt-1 max-w-xl text-sm text-[#667B90]">Consulte diretamente pela data de abate ou localize as datas e os sequenciais disponíveis a partir da data de desossa e da ordem.</p>
            </CardContent>
          </Card>
        ) : (
          <section className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Indicador titulo="Animais retornados" valor={resultado.total} />
              <Indicador titulo="Com classificação" valor={totalClassificados} destaque />
              <Indicador titulo="Faixas encontradas" valor={classes.length} />
              <Indicador titulo="Selecionados para teste" valor={selecionados.length} destaque={selecionados.length > 0} />
            </div>

            {rastreioDesossa && (
              <Card className="overflow-hidden border-[#B8A1C9] bg-white shadow-sm">
                <div className="border-b border-[#D9CEE2] bg-[#F0EAF5] px-4 py-3">
                  <h2 className="font-black text-[#50336B]">Ordens da desossa de {formatarData(rastreioDesossa.DATA_DESOSSA)}</h2>
                  <p className="mt-1 text-xs font-semibold text-[#6B4B82]">As datas de abate são identificadas pelas entradas já vinculadas. Os sequenciais abaixo continuam disponíveis nessas mesmas datas; eles são candidatos à desossa, não uma reserva definitiva da ordem.</p>
                </div>
                <CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
                  {rastreioDesossa.ORDENS.map((item) => (
                    <button key={item.NROORDEM} type="button" onClick={() => { setOrdem(String(item.NROORDEM)); if (modo !== "DESOSSA") setModo("DESOSSA"); }} className="rounded-xl border border-[#CDBDD8] bg-[#FAF7FC] p-4 text-left transition hover:border-[#80609A] hover:shadow-sm">
                      <div className="flex items-center justify-between gap-3"><span className="text-base font-black text-[#173D6E]">Ordem {item.NROORDEM}</span><span className="rounded-full bg-[#E3D8EB] px-2 py-1 text-[10px] font-black text-[#50336B]">{item.SEQUENCIAS_JA_UTILIZADAS} já utilizados</span></div>
                      <p className="mt-2 line-clamp-2 text-xs font-semibold text-[#526A80]">{item.DESCRICAO || "Sem descrição"}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">{item.DATAS_ABATE.length ? item.DATAS_ABATE.map((data) => <span key={data} className="rounded-md border border-[#8FB1C9] bg-[#E4EFF6] px-2 py-1 text-[10px] font-black text-[#174A78]">Abate {formatarData(data)}</span>) : <span className="text-[10px] font-bold text-[#A05200]">Ainda sem data de abate vinculada</span>}</div>
                    </button>
                  ))}
                  {!rastreioDesossa.ORDENS.length && <p className="md:col-span-2 xl:col-span-3 rounded-lg bg-[#FFF1F0] p-4 text-sm font-bold text-[#A33A32]">Nenhuma ordem encontrada para os filtros informados.</p>}
                </CardContent>
              </Card>
            )}

            <Card className="border-[#B8CCDC] bg-white shadow-sm">
              <CardContent className="flex flex-wrap gap-2 p-4">
                {resumoClasses.map((item) => (
                  <button
                    key={item.nome}
                    type="button"
                    onClick={() => setClasse(classe === item.nome ? "" : item.nome)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${corClasse(item.nome)} ${classe === item.nome ? "ring-2 ring-[#173D6E] ring-offset-2" : "hover:-translate-y-0.5"}`}
                  >
                    <span className="block text-xs font-black">{item.nome}</span>
                    <span className="text-[10px] font-bold opacity-75">{item.quantidade} animal(is)</span>
                  </button>
                ))}
                {!resumoClasses.length && <p className="text-sm font-bold text-[#667B90]">Nenhuma classificação retornada para a data.</p>}
              </CardContent>
            </Card>

            <Card className="overflow-hidden border-[#B8CCDC] bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-[#D5E0E9] p-4 xl:flex-row xl:items-end xl:justify-between">
                <div className="grid flex-1 gap-3 sm:grid-cols-[minmax(260px,1fr)_220px]">
                  <label className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Pesquisar no resultado</span>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#607A96]" />
                      <Input value={pesquisa} onChange={(event) => setPesquisa(event.target.value)} placeholder="Sequencial, lote, classe, brinco..." className="border-[#B8CCDC] pl-9" />
                    </div>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Classificação</span>
                    <select value={classe} onChange={(event) => setClasse(event.target.value)} className="h-10 w-full rounded-md border border-[#B8CCDC] bg-white px-3 text-sm font-bold text-[#173D6E]">
                      <option value="">Todas as classes</option>
                      {classes.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={copiarJson} disabled={!filtrados.length} className="border-[#B8CCDC] font-bold"><ClipboardCopy className="mr-2 h-4 w-4" />Copiar JSON</Button>
                  <Button type="button" variant="outline" onClick={exportarCsv} disabled={!filtrados.length} className="border-[#B8CCDC] font-bold"><Download className="mr-2 h-4 w-4" />Exportar CSV</Button>
                </div>
              </div>

              <div className="max-h-[64vh] overflow-auto">
                <table className="w-full min-w-[1640px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#173D6E] text-white shadow-sm">
                    <tr>
                      <th className="w-12 px-3 py-3 text-center"><input type="checkbox" checked={todosVisiveisSelecionados} onChange={alternarTodosVisiveis} aria-label="Selecionar linhas visíveis" className="h-4 w-4 accent-[#D9B44A]" /></th>
                      <th className="px-3 py-3">Sequencial</th>
                      <th className="px-3 py-3">Data de abate</th>
                      <th className="px-3 py-3">Ordem(ns)</th>
                      <th className="px-3 py-3">Lote</th>
                      <th className="px-3 py-3">Data da avaliação</th>
                      <th className="px-3 py-3">Acabamento</th>
                      <th className="px-3 py-3">Classe</th>
                      <th className="px-3 py-3">Sexo</th>
                      <th className="px-3 py-3">Raça</th>
                      <th className="px-3 py-3">Dentição</th>
                      <th className="px-3 py-3">Brinco</th>
                      <th className="px-3 py-3">Conformação</th>
                      <th className="px-3 py-3 text-center">Lesões</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map(({ animal, chave }) => {
                      const marcado = selecionados.includes(chave);
                      return (
                        <tr key={chave} className={`border-t border-[#D9E3EA] transition ${marcado ? "bg-[#FFF4CC]" : "hover:bg-[#F1F6FA]"}`}>
                          <td className="px-3 py-3 text-center"><input type="checkbox" checked={marcado} onChange={() => setSelecionados((atuais) => atuais.includes(chave) ? atuais.filter((item) => item !== chave) : [...atuais, chave])} aria-label={`Selecionar animal ${texto(animal.animal)}`} className="h-4 w-4 accent-[#173D6E]" /></td>
                          <td className="px-3 py-3 text-base font-black text-[#123F70]">{texto(animal.animal) || "-"}</td>
                          <td className="whitespace-nowrap px-3 py-3 font-black text-[#174A78]">{formatarData(animal.data_abate)}</td>
                          <td className="px-3 py-3 font-black text-[#50336B]">{animal.ordens_candidatas?.length ? animal.ordens_candidatas.join(", ") : "-"}</td>
                          <td className="px-3 py-3 font-black text-[#526A80]">{texto(animal.lote) || "-"}</td>
                          <td className="whitespace-nowrap px-3 py-3 font-semibold text-[#304D68]">{texto(animal.data) || "-"}</td>
                          <td className="px-3 py-3"><span className="inline-flex min-w-10 justify-center rounded-md bg-[#102F53] px-2.5 py-1 text-sm font-black text-white">{texto(animal.acabamento) || "-"}</span></td>
                          <td className="px-3 py-3"><span className={`inline-flex rounded-md border px-2.5 py-1 font-black ${corClasse(animal.classe)}`}>{texto(animal.classe) || "Sem classificação"}</span></td>
                          <td className="px-3 py-3 font-semibold text-[#304D68]">{texto(animal.sexo) || texto(animal.sigla_sexo) || "-"}</td>
                          <td className="px-3 py-3 font-semibold text-[#304D68]">{texto(animal.raca) || texto(animal.sigla_raca) || "-"}</td>
                          <td className="px-3 py-3 font-bold text-[#304D68]">{texto(animal.denticao) || "-"}</td>
                          <td className="px-3 py-3 font-bold text-[#304D68]">{texto(animal.brinco) || "-"}</td>
                          <td className="px-3 py-3 font-bold text-[#304D68]">{texto(animal.conformacao) || "-"}</td>
                          <td className="px-3 py-3 text-center font-black text-[#304D68]">{animal.lesoes?.length || 0}</td>
                        </tr>
                      );
                    })}
                    {!filtrados.length && <tr><td colSpan={14} className="px-4 py-14 text-center font-bold text-[#667B90]">Nenhum animal corresponde aos filtros da tela.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D5E0E9] bg-[#EDF3F7] px-4 py-3 text-xs font-bold text-[#526A80]">
                <span>{filtrados.length} de {resultado.total} registro(s) visível(is)</span>
                <span>{selecionados.length ? `${selecionados.length} selecionado(s); copiar e exportar usarão somente estes.` : "Sem seleção; copiar e exportar usarão todas as linhas visíveis."}</span>
              </div>
            </Card>
          </section>
        )}
      </div>
    </div>
  );
}

function AcoesConsulta({
  carregando,
  onLimpar,
  onConsultar,
  rotulo,
}: {
  carregando: boolean;
  onLimpar: () => void;
  onConsultar: () => void;
  rotulo: string;
}) {
  return (
    <div className="flex gap-2">
      <Button type="button" variant="outline" onClick={onLimpar} className="border-[#B8CCDC] font-bold"><X className="mr-2 h-4 w-4" />Limpar</Button>
      <Button type="button" onClick={onConsultar} disabled={carregando} className="min-w-44 bg-[#173D6E] font-black hover:bg-[#102F53]">
        {carregando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
        {carregando ? "Consultando..." : rotulo}
      </Button>
    </div>
  );
}

function Indicador({ titulo, valor, destaque = false }: { titulo: string; valor: number; destaque?: boolean }) {
  return (
    <Card className={`border shadow-sm ${destaque ? "border-[#7FA9C7] bg-[#E4EFF6]" : "border-[#B8CCDC] bg-white"}`}>
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <div><p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#607A96]">{titulo}</p><p className="mt-1 text-2xl font-black text-[#102F53]">{valor.toLocaleString("pt-BR")}</p></div>
        {destaque && <CheckCircle2 className="h-6 w-6 text-[#1B5D85]" />}
      </CardContent>
    </Card>
  );
}

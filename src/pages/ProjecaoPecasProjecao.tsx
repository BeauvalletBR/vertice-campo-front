import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, CalendarDays, FileDown, Loader2, PackageSearch, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { exportarRelatorioProjecaoPecas, type ProjecaoPecasRelatorioSecao } from "@/lib/projecao-pecas-projecao-report";
import {
  consultarDatasDisponiveisProjecaoPecas,
  gerarProjecaoMateriasPrimas,
  PROJECAO_PECAS_CLASSES,
  PROJECAO_PECAS_CLASSE_LABELS,
  type ProjecaoPecasClasse,
  type ProjecaoPecasDataDisponivel,
  type ProjecaoPecasProjecaoResponse,
} from "@/services/projecao-pecas";

type Quarteio = "" | "DIANTEIRO" | "TRASEIRO" | "PONTA DE AGULHA";

const PROJECAO_STORAGE_KEY = "vertice:projecao-pecas:projecao:v2";

interface ProjecaoPersistida {
  dataAbate: string;
  quarteio: Quarteio;
  padraoCorte: string;
  seqCamara: string;
  projecao: ProjecaoPecasProjecaoResponse | null;
}

const carregarProjecaoPersistida = (): ProjecaoPersistida => {
  const estadoPadrao: ProjecaoPersistida = {
    dataAbate: "",
    quarteio: "TRASEIRO",
    padraoCorte: "ELEGIVEIS",
    seqCamara: "",
    projecao: null,
  };
  try {
    const estadoSalvo = sessionStorage.getItem(PROJECAO_STORAGE_KEY);
    return estadoSalvo ? { ...estadoPadrao, ...JSON.parse(estadoSalvo) } : estadoPadrao;
  } catch {
    return estadoPadrao;
  }
};

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

const formatarData = (valor?: string | null) => {
  if (!valor) return "-";
  const partes = valor.slice(0, 10).split("-");
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : valor;
};

export default function ProjecaoPecasProjecao() {
  const [estadoInicial] = useState(carregarProjecaoPersistida);
  const [dataAbate, setDataAbate] = useState(estadoInicial.dataAbate);
  const [quarteio, setQuarteio] = useState<Quarteio>(estadoInicial.quarteio);
  const [padraoCorte, setPadraoCorte] = useState(estadoInicial.padraoCorte);
  const [seqCamara, setSeqCamara] = useState(estadoInicial.seqCamara);
  const [projecao, setProjecao] = useState<ProjecaoPecasProjecaoResponse | null>(estadoInicial.projecao);
  const [carregando, setCarregando] = useState(false);
  const [datasDisponiveis, setDatasDisponiveis] = useState<ProjecaoPecasDataDisponivel[]>([]);
  const [carregandoDatas, setCarregandoDatas] = useState(true);
  const [gerandoRelatorio, setGerandoRelatorio] = useState(false);

  const selecionarCamara = (valor: string) => {
    setSeqCamara(valor);
    setDataAbate("");
    setProjecao(null);
  };

  useEffect(() => {
    sessionStorage.setItem(
      PROJECAO_STORAGE_KEY,
      JSON.stringify({ dataAbate, quarteio, padraoCorte, seqCamara, projecao }),
    );
  }, [dataAbate, quarteio, padraoCorte, seqCamara, projecao]);

  useEffect(() => {
    let ativo = true;
    consultarDatasDisponiveisProjecaoPecas()
      .then((datas) => {
        if (ativo) setDatasDisponiveis(datas);
      })
      .catch((error) => {
        if (ativo) toast.error(error instanceof Error ? error.message : "Não foi possível consultar as datas disponíveis.");
      })
      .finally(() => {
        if (ativo) setCarregandoDatas(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const gerar = async () => {
    if (!dataAbate && !seqCamara) {
      toast.warning("Selecione uma câmara ou uma data de abate.");
      return;
    }
    setCarregando(true);
    try {
      setProjecao(await gerarProjecaoMateriasPrimas(
        dataAbate,
        quarteio,
        padraoCorte,
        seqCamara && seqCamara !== "SEM_CAMARA" ? Number(seqCamara) : undefined,
        seqCamara === "SEM_CAMARA",
      ));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar a projeção.");
    } finally {
      setCarregando(false);
    }
  };

  const gerarRelatorio = async () => {
    if (!projecao) {
      toast.warning("Gere a projeção antes de exportar o relatório.");
      return;
    }
    setGerandoRelatorio(true);
    try {
      let geral = projecao;
      const secoes: ProjecaoPecasRelatorioSecao[] = [];
      if (dataAbate) {
        if (seqCamara) {
          geral = await gerarProjecaoMateriasPrimas(dataAbate, quarteio, padraoCorte);
        }
        const registrosData = datasDisponiveis.filter((item) =>
          item.DTAABATE.slice(0, 10) === dataAbate && (!quarteio || item.QUARTEIO === quarteio),
        );
        const opcoesCamara = [...new Map(registrosData.map((item) => [
          item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA),
          item,
        ])).entries()].filter(([chave]) => !seqCamara || chave === seqCamara);
        const resultados = await Promise.allSettled(opcoesCamara.map(async ([chave, item]) => {
          const resultado = chave === seqCamara && projecao.DATAS_ABATE?.length === 1
            ? projecao
            : await gerarProjecaoMateriasPrimas(
              dataAbate,
              quarteio,
              padraoCorte,
              chave !== "SEM_CAMARA" ? Number(chave) : undefined,
              chave === "SEM_CAMARA",
            );
          return {
            dataAbate,
            camara: item.CAMARA_REDUZIDA || item.CAMARA || (chave === "SEM_CAMARA" ? "Sem câmara" : `Câmara ${chave}`),
            projecao: resultado,
          } satisfies ProjecaoPecasRelatorioSecao;
        }));
        resultados.forEach((resultado) => {
          if (resultado.status === "fulfilled") secoes.push(resultado.value);
        });
        const falhas = resultados.filter((resultado) => resultado.status === "rejected").length;
        if (falhas) toast.warning(`${falhas} câmara(s) não puderam ser detalhadas no relatório.`);
      } else if (seqCamara) {
        const datas = [...new Set(datasDisponiveis
          .filter((item) => (item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA)) === seqCamara && (!quarteio || item.QUARTEIO === quarteio))
          .map((item) => item.DTAABATE.slice(0, 10)))].sort();
        const referencia = datasDisponiveis.find((item) => (item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA)) === seqCamara);
        const nomeCamara = referencia?.CAMARA_REDUZIDA || referencia?.CAMARA || (seqCamara === "SEM_CAMARA" ? "Sem câmara" : `Câmara ${seqCamara}`);
        const resultados = await Promise.allSettled(datas.map(async (data) => ({
          dataAbate: data,
          camara: nomeCamara,
          projecao: await gerarProjecaoMateriasPrimas(
            data,
            quarteio,
            padraoCorte,
            seqCamara !== "SEM_CAMARA" ? Number(seqCamara) : undefined,
            seqCamara === "SEM_CAMARA",
          ),
        } satisfies ProjecaoPecasRelatorioSecao)));
        resultados.forEach((resultado) => {
          if (resultado.status === "fulfilled") secoes.push(resultado.value);
        });
      }
      if (secoes.length === 0) {
        secoes.push({
          dataAbate: dataAbate || projecao.DTAABATE || "",
          camara: projecao.CAMARA || (projecao.SEQCAMARA ? `Câmara ${projecao.SEQCAMARA}` : "Todas as câmaras"),
          projecao,
        });
      }
      await exportarRelatorioProjecaoPecas({
        geral,
        secoes: secoes.sort((a, b) => a.dataAbate.localeCompare(b.dataAbate) || a.camara.localeCompare(b.camara, "pt-BR")),
        quarteio: quarteio || "Todos",
        padraoCorte: padraoCorte === "ELEGIVEIS" ? "Produtivos (sem TFRIO e CONSERVA)" : "Todos",
      });
      toast.success("Relatório da projeção gerado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o relatório.");
    } finally {
      setGerandoRelatorio(false);
    }
  };

  return (
    <div className="min-h-full bg-[#F4F7FA] p-3 sm:p-5 lg:p-7">
      <div className="mx-auto max-w-[1600px]">
        <header className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(520px,0.8fr)] xl:items-start">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C9D8E6] bg-white text-[#174A78] shadow-sm"><Sparkles className="h-5 w-5" /></span>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#607A96]">PCP · Classificação</p>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-[#102F53] sm:text-3xl">Projeção por data de abate</h1>
              <p className="mt-1 text-sm font-medium text-[#667B90]">Consulte a matéria-prima disponível e projete a classificação dos cortes.</p>
            </div>
          </div>
          <DatasDisponiveis
            datas={datasDisponiveis}
            carregando={carregandoDatas}
            seqCamara={seqCamara}
            onSelecionarCamara={selecionarCamara}
            onSelecionar={(item) => {
              setDataAbate(item.DTAABATE.slice(0, 10));
              setQuarteio(item.QUARTEIO === "OUTROS" ? "" : item.QUARTEIO as Quarteio);
              setSeqCamara(item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA));
              setProjecao(null);
            }}
          />
        </header>

        <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#7FA9C7] bg-[#E4EFF6] px-4 py-3 text-[#173D6E]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div><p className="text-sm font-black">O que aparece nesta projeção</p><p className="mt-0.5 text-xs font-semibold leading-5 text-[#315F88]">Somente matérias-primas que ainda estão disponíveis no estoque e ainda não entraram em uma ordem de desossa. Depois que o item entra na desossa, ele deixa esta projeção e passa a aparecer no Realizado.</p></div>
        </div>

        <Card className="mt-5 border-[#CBD8E3] bg-white shadow-sm">
          <CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-[minmax(170px,0.75fr)_minmax(170px,0.75fr)_minmax(210px,0.9fr)_minmax(240px,1.1fr)_auto] xl:items-end">
            <label className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Data de abate</span>
              <Input type="date" value={dataAbate} onChange={(event) => { setDataAbate(event.target.value); setProjecao(null); }} />
            </label>
            <label className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Câmara</span>
              <select value={seqCamara} onChange={(event) => selecionarCamara(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-bold text-[#173D6E] ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <option value="">Todas as câmaras</option>
                {[...new Map(datasDisponiveis.filter((item) => item.SEQCAMARA != null).map((item) => [String(item.SEQCAMARA), item])).values()].sort((a, b) => String(a.CAMARA_REDUZIDA || a.CAMARA || a.SEQCAMARA).localeCompare(String(b.CAMARA_REDUZIDA || b.CAMARA || b.SEQCAMARA), "pt-BR")).map((item) => <option key={item.SEQCAMARA} value={String(item.SEQCAMARA)}>{item.CAMARA_REDUZIDA || item.CAMARA || `Câmara ${item.SEQCAMARA}`}</option>)}
                {datasDisponiveis.some((item) => item.SEQCAMARA == null) && <option value="SEM_CAMARA">Sem câmara</option>}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Quarteio</span>
              <select value={quarteio} onChange={(event) => { setQuarteio(event.target.value as Quarteio); setProjecao(null); }} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-bold text-[#173D6E] ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <option value="">Todos os cortes</option>
                <option value="DIANTEIRO">Dianteiro</option>
                <option value="TRASEIRO">Traseiro</option>
                <option value="PONTA DE AGULHA">Ponta de agulha</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.1em] text-[#526A80]">Padrão de corte</span>
              <select value={padraoCorte} onChange={(event) => { setPadraoCorte(event.target.value); setProjecao(null); }} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-bold text-[#173D6E] ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <option value="ELEGIVEIS">Produtivos (sem TFRIO e CONSERVA)</option>
                <option value="TODOS">Todos</option>
              </select>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row xl:flex-col 2xl:flex-row">
              <Button onClick={gerar} disabled={carregando || gerandoRelatorio || (!dataAbate && !seqCamara)} className="h-10 min-w-48 bg-[#174A78] font-black hover:bg-[#123B61]">
                {carregando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PackageSearch className="mr-2 h-4 w-4" />}
                {carregando ? "Consultando..." : dataAbate ? "Gerar projeção" : seqCamara ? "Analisar toda a câmara" : "Selecione uma câmara"}
              </Button>
              <Button type="button" variant="outline" onClick={() => void gerarRelatorio()} disabled={!projecao || gerandoRelatorio || carregando} className="h-10 border-[#174A78] font-black text-[#174A78] hover:bg-[#EAF1F6]">
                {gerandoRelatorio ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
                {gerandoRelatorio ? "Montando..." : "Relatório PDF"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {projecao ? <ResultadoProjecao projecao={projecao} /> : seqCamara && !dataAbate ? (
          <AnaliseCamara
            datas={datasDisponiveis}
            seqCamara={seqCamara}
            quarteio={quarteio}
            onSelecionarData={(data) => {
              setDataAbate(data);
              setProjecao(null);
            }}
          />
        ) : (
          <Card className="mt-4 border-[#CBD8E3] bg-white shadow-sm"><CardContent className="flex min-h-56 flex-col items-center justify-center text-center text-[#6B7F92]"><CalendarDays className="h-9 w-9 text-[#9BB0C2]" /><p className="mt-3 font-bold">Escolha uma câmara acima e depois selecione uma das datas de abate disponíveis.</p></CardContent></Card>
        )}
      </div>
    </div>
  );
}

function AnaliseCamara({
  datas,
  seqCamara,
  quarteio,
  onSelecionarData,
}: {
  datas: ProjecaoPecasDataDisponivel[];
  seqCamara: string;
  quarteio: Quarteio;
  onSelecionarData: (data: string) => void;
}) {
  const registros = datas.filter((item) => {
    const chave = item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA);
    return chave === seqCamara && (!quarteio || item.QUARTEIO === quarteio);
  });
  const referencia = registros[0] || datas.find((item) => (item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA)) === seqCamara);
  const nome = referencia?.CAMARA_REDUZIDA || referencia?.CAMARA || (seqCamara === "SEM_CAMARA" ? "Sem câmara" : `Câmara ${seqCamara}`);
  const porData = [...registros.reduce((mapa, item) => {
    const data = item.DTAABATE.slice(0, 10);
    const atual = mapa.get(data) || { data, quantidade: 0, peso: 0, cortes: 0, quarteios: new Set<string>() };
    atual.quantidade += Number(item.QUANTIDADE_DISPONIVEL || 0);
    atual.peso += Number(item.PESO_LIQUIDO || 0);
    atual.cortes += Number(item.TIPOS_PRODUTO || 0);
    atual.quarteios.add(item.QUARTEIO);
    mapa.set(data, atual);
    return mapa;
  }, new Map<string, { data: string; quantidade: number; peso: number; cortes: number; quarteios: Set<string> }>()).values()]
    .sort((a, b) => b.data.localeCompare(a.data));
  const totalPecas = porData.reduce((total, item) => total + item.quantidade, 0);
  const totalPeso = porData.reduce((total, item) => total + item.peso, 0);

  return (
    <Card className="mt-4 overflow-hidden border-[#B9CCDA] bg-white shadow-sm">
      <div className="border-b border-[#D5E0E9] bg-[#173D6E] px-5 py-4 text-white">
        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#C8DCEA]">Análise consolidada da câmara</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-black">{nome}</h2>
            <p className="mt-0.5 text-xs font-semibold text-[#D8E6F0]">Todas as datas de abate que ainda possuem matéria-prima disponível{quarteio ? ` em ${quarteio.toLowerCase()}` : ""}.</p>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-black">{porData.length} data(s)</span>
        </div>
      </div>
      <CardContent className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#C7D7E3] bg-[#F2F7FA] p-3"><p className="text-[10px] font-black uppercase text-[#607A96]">Datas disponíveis</p><p className="mt-1 text-2xl font-black text-[#173D6E]">{porData.length}</p></div>
          <div className="rounded-xl border border-[#A9CFBF] bg-[#EDF8F3] p-3"><p className="text-[10px] font-black uppercase text-[#39715E]">Peças disponíveis</p><p className="mt-1 text-2xl font-black text-[#08734F]">{numero.format(totalPecas)}</p></div>
          <div className="rounded-xl border border-[#CFBF9D] bg-[#FBF7ED] p-3"><p className="text-[10px] font-black uppercase text-[#79633B]">Peso disponível</p><p className="mt-1 text-2xl font-black text-[#6A532A]">{numero.format(totalPeso)} kg</p></div>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-[#D5E0E9]">
          <div className="bg-[#EAF1F6] px-4 py-2.5"><p className="text-xs font-black uppercase tracking-[0.08em] text-[#36546F]">Escolha a data que deseja projetar</p></div>
          <div className="divide-y divide-[#DFE7ED]">
            {porData.length ? porData.map((item) => (
              <button key={item.data} type="button" onClick={() => onSelecionarData(item.data)} className="grid w-full gap-2 px-4 py-3 text-left transition hover:bg-[#F2F7FA] sm:grid-cols-[130px_1fr_120px_140px_auto] sm:items-center">
                <span className="text-base font-black text-[#173D6E]">{formatarData(item.data)}</span>
                <span className="text-xs font-bold text-[#607A96]">{[...item.quarteios].join(" · ")}</span>
                <span className="font-black text-[#08734F]">{numero.format(item.quantidade)} peças</span>
                <span className="font-black text-[#6A532A]">{numero.format(item.peso)} kg</span>
                <span className="rounded-lg bg-[#174A78] px-3 py-2 text-center text-xs font-black text-white">Usar data</span>
              </button>
            )) : <p className="px-4 py-8 text-center text-sm font-bold text-[#607A96]">Não há datas disponíveis para os filtros selecionados.</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function DatasDisponiveis({
  datas,
  carregando,
  seqCamara,
  onSelecionarCamara,
  onSelecionar,
}: {
  datas: ProjecaoPecasDataDisponivel[];
  carregando: boolean;
  seqCamara: string;
  onSelecionarCamara: (valor: string) => void;
  onSelecionar: (item: ProjecaoPecasDataDisponivel) => void;
}) {
  const chaveCamara = (item: ProjecaoPecasDataDisponivel) => item.SEQCAMARA == null ? "SEM_CAMARA" : String(item.SEQCAMARA);
  const datasVisiveis = seqCamara
    ? datas.filter((item) => chaveCamara(item) === seqCamara)
    : datas;
  const camaraSelecionada = seqCamara
    ? datas.find((item) => chaveCamara(item) === seqCamara)
    : null;
  const camaras = [...new Map(datas.map((item) => [chaveCamara(item), item])).entries()]
    .sort(([, a], [, b]) => {
      if (a.SEQCAMARA == null) return 1;
      if (b.SEQCAMARA == null) return -1;
      return String(a.CAMARA_REDUZIDA || a.CAMARA || a.SEQCAMARA).localeCompare(String(b.CAMARA_REDUZIDA || b.CAMARA || b.SEQCAMARA), "pt-BR");
    });
  const nomeCamara = (item?: ProjecaoPecasDataDisponivel | null) => item
    ? item.CAMARA_REDUZIDA || item.CAMARA || (item.SEQCAMARA == null ? "Sem câmara" : `Câmara ${item.SEQCAMARA}`)
    : "Todas as câmaras";
  return (
    <Card className="overflow-hidden border-[#CBD8E3] bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-[#D5E0E9] px-4 py-2.5">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#607A96]">Estoque por abate</p>
          <h2 className="text-sm font-black text-[#173D6E]">{seqCamara ? `Datas em ${nomeCamara(camaraSelecionada)}` : "Câmaras e datas disponíveis"}</h2>
        </div>
        <CalendarDays className="h-5 w-5 text-[#174A78]" />
      </div>
      {!carregando && camaras.length > 0 && (
        <div className="flex gap-2 overflow-x-auto border-b border-[#D5E0E9] bg-[#F7FAFC] px-3 py-2.5">
          <button
            type="button"
            onClick={() => onSelecionarCamara("")}
            className={`shrink-0 rounded-lg border px-3 py-2 text-left transition ${seqCamara === "" ? "border-[#174A78] bg-[#174A78] text-white" : "border-[#C8D7E3] bg-white text-[#173D6E] hover:border-[#7FA9C7]"}`}
          >
            <span className="block text-xs font-black">Todas</span>
            <span className={`text-[10px] font-bold ${seqCamara === "" ? "text-[#DDEAF4]" : "text-[#607A96]"}`}>{camaras.length} opções</span>
          </button>
          {camaras.map(([chave, item]) => {
            const registros = datas.filter((data) => chaveCamara(data) === chave);
            const datasUnicas = new Set(registros.map((data) => data.DTAABATE.slice(0, 10))).size;
            const quantidade = registros.reduce((total, data) => total + Number(data.QUANTIDADE_DISPONIVEL || 0), 0);
            const selecionada = seqCamara === chave;
            return (
              <button
                key={chave}
                type="button"
                onClick={() => onSelecionarCamara(chave)}
                className={`min-w-32 shrink-0 rounded-lg border px-3 py-2 text-left transition ${selecionada ? "border-[#174A78] bg-[#174A78] text-white" : chave === "SEM_CAMARA" ? "border-[#D6A24B] bg-[#FFF8E8] text-[#704A08] hover:border-[#B98325]" : "border-[#C8D7E3] bg-white text-[#173D6E] hover:border-[#7FA9C7]"}`}
              >
                <span className="block text-xs font-black">{nomeCamara(item)}</span>
                <span className={`mt-0.5 block text-[10px] font-bold ${selecionada ? "text-[#DDEAF4]" : "text-[#607A96]"}`}>{datasUnicas} data(s) · {numero.format(quantidade)} peças</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="max-h-40 overflow-auto">
        <table className="w-full min-w-[590px] text-left text-[11px]">
          <thead className="sticky top-0 bg-[#EAF1F6] text-[#36546F]">
            <tr>
              <th className="px-3 py-2 font-black uppercase">Data</th>
              <th className="px-3 py-2 font-black uppercase">Partição</th>
              <th className="px-3 py-2 font-black uppercase">Câmara</th>
              <th className="px-3 py-2 text-right font-black uppercase">Peças</th>
              <th className="px-3 py-2 text-right font-black uppercase">Cortes</th>
            </tr>
          </thead>
          <tbody>
            {carregando ? (
              <tr><td colSpan={5} className="px-3 py-5 text-center font-bold text-[#607A96]"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Buscando estoque...</td></tr>
            ) : datasVisiveis.length ? datasVisiveis.map((item, indice) => (
              <tr
                key={`${item.DTAABATE}-${item.QUARTEIO}-${item.SEQCAMARA ?? "sem-camara"}-${indice}`}
                className="cursor-pointer border-t border-[#DFE7ED] hover:bg-[#F0F6FA]"
                onClick={() => onSelecionar(item)}
                title="Usar esta data e partição na projeção"
              >
                <td className="whitespace-nowrap px-3 py-2 font-black text-[#173D6E]">{formatarData(item.DTAABATE)}</td>
                <td className="px-3 py-2 font-bold text-[#526A80]">{item.QUARTEIO}</td>
                <td className="px-3 py-2 font-black text-[#315F88]">{item.CAMARA_REDUZIDA || item.CAMARA || (item.SEQCAMARA ? `Câmara ${item.SEQCAMARA}` : "Sem câmara")}</td>
                <td className="px-3 py-2 text-right text-sm font-black text-[#08734F]">{numero.format(item.QUANTIDADE_DISPONIVEL)}</td>
                <td className="px-3 py-2 text-right font-bold text-[#526A80]">{numero.format(item.TIPOS_PRODUTO)}</td>
              </tr>
            )) : (
              <tr><td colSpan={5} className="px-3 py-5 text-center font-bold text-[#607A96]">{seqCamara ? "Esta opção não possui peças disponíveis em nenhuma data de abate." : "Nenhuma câmara ou data com estoque encontrada."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ResultadoProjecao({ projecao }: { projecao: ProjecaoPecasProjecaoResponse }) {
  const [detalhesAbertos, setDetalhesAbertos] = useState(false);
  const sequenciasConsultadas = projecao.SEQUENCIAS_CONSULTADAS || [];
  const sequenciasSemClassificacao = projecao.SEQUENCIAS_SEM_CLASSIFICACAO || [];
  const totalSequencias = sequenciasConsultadas.length;
  const totalClassificadas = Math.max(0, totalSequencias - sequenciasSemClassificacao.length);
  const cobertura = totalSequencias > 0 ? (totalClassificadas / totalSequencias) * 100 : 0;
  const datasAnalisadas = projecao.DATAS_ABATE || (projecao.DTAABATE ? [projecao.DTAABATE] : []);
  const estiloCobertura = cobertura >= 99.999
    ? "border-[#7AC7A7] bg-[#E8F6EF] text-[#08734F]"
    : cobertura >= 50
      ? "border-[#F0B35A] bg-[#FFF8EA] text-[#A05200]"
      : "border-[#E8A4A4] bg-[#FDECEC] text-[#B42318]";
  return (
    <section className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
        {[
          ["Data de abate", datasAnalisadas.length > 1 ? `${datasAnalisadas.length} datas analisadas` : formatarData(datasAnalisadas[0])],
          ["Quarteio", projecao.QUARTEIO === "TODOS" ? "Todos" : projecao.QUARTEIO],
          ["Câmara", projecao.CAMARA || (projecao.SEQCAMARA ? `Câmara ${projecao.SEQCAMARA}` : "Todas")],
          ["Padrão de corte", projecao.PADRAO_CORTE === "ELEGIVEIS" ? "Sem TFRIO / CONSERVA" : projecao.PADRAO_CORTE],
          ["Quantidade disponível", numero.format(projecao.QUANTIDADE_DISPONIVEL)],
          ["Peso líquido", `${numero.format(projecao.PESO_LIQUIDO_DISPONIVEL)} kg`],
        ].map(([rotulo, valor]) => <Card key={rotulo} className="min-w-0 border-[#CBD8E3] bg-white shadow-sm"><CardContent className="min-w-0 p-4"><p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#607A96]">{rotulo}</p><p className={`mt-1 font-black text-[#102F53] ${rotulo === "Padrão de corte" ? "break-words text-base leading-tight" : "whitespace-nowrap text-xl"}`}>{valor}</p></CardContent></Card>)}
        <Card
          role="button"
          tabIndex={0}
          onClick={() => setDetalhesAbertos(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setDetalhesAbertos(true);
            }
          }}
          className={`cursor-pointer shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${estiloCobertura}`}
        >
          <CardContent className="p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.1em]">Classificação de gordura</p>
            <p className="mt-1 whitespace-nowrap text-xl font-black">{formatarPercentualCobertura(cobertura)}</p>
            <p className="mt-1 text-[10px] font-bold opacity-80">{totalClassificadas} de {totalSequencias} sequências · ver detalhes</p>
          </CardContent>
        </Card>
      </div>

      <Dialog open={detalhesAbertos} onOpenChange={setDetalhesAbertos}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Classificação do acabamento de gordura</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className={`rounded-xl border p-4 ${estiloCobertura}`}>
              <p className="text-3xl font-black">{formatarPercentualCobertura(cobertura)}</p>
              <p className="mt-1 text-sm font-bold">{totalClassificadas} de {totalSequencias} sequências possuem classificação.</p>
            </div>
            {sequenciasSemClassificacao.length > 0 ? (
              <div>
                <p className="flex items-center gap-2 font-black text-[#8A4300]"><AlertTriangle className="h-4 w-4" />Sequências sem classificação</p>
                <div className="mt-3 flex max-h-52 flex-wrap gap-2 overflow-auto">
                  {sequenciasSemClassificacao.map((sequencia) => <span key={sequencia} className="rounded-md border border-[#F0B35A] bg-[#FFF8EA] px-2.5 py-1 text-xs font-black text-[#8A4300]">{sequencia}</span>)}
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-[#E8F6EF] p-3 text-sm font-black text-[#08734F]">Todas as sequências consultadas possuem classificação.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Card className="overflow-hidden border-[#BFD4C8] bg-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#D5E0E9] px-5 py-4">
          <div><h2 className="font-black text-[#173D6E]">Peças projetadas por seleção</h2><p className="text-xs text-[#6B7F92]">Resultado da classificação aplicado à matriz configurada, preservando quantidades inteiras.</p></div>
          <span className="rounded-full bg-[#E8F6EF] px-3 py-1 text-xs font-black text-[#08734F]">{numero.format(projecao.PROJECOES_PRODUTOS.reduce((soma, grupo) => soma + grupo.QUANTIDADE_BASE, 0))} unidades-base</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="bg-[#173D6E] text-white"><tr><th className="px-4 py-3">Grupo / seleção</th><th className="px-4 py-3">SEQPRODUTOS</th>{PROJECAO_PECAS_CLASSES.map((classe) => <th key={classe} className="whitespace-nowrap px-4 py-3 text-center">{PROJECAO_PECAS_CLASSE_LABELS[classe]}</th>)}<th className="px-4 py-3 text-right">Total projetado</th></tr></thead>
            <tbody>{projecao.PROJECOES_PRODUTOS.flatMap((grupo) => [
              <tr key={`grupo-${grupo.ID_GRUPO}`} className="border-t border-[#C7D7E3] bg-[#EAF1F6]"><td className="px-4 py-3 font-black text-[#173D6E]">{grupo.GRUPO}<span className="ml-2 text-[10px] text-[#607A96]">{grupo.QUANTIDADE_BASE} {grupo.QUARTEIO.toLowerCase()}(s)</span></td><td className="px-4 py-3 text-[#607A96]">Base da família</td>{PROJECAO_PECAS_CLASSES.map((classe) => <td key={classe} className="px-4 py-3 text-center font-black text-[#36546F]">{numero.format(grupo.CLASSIFICACOES_BASE[classe] || 0)}</td>)}<td className="px-4 py-3 text-right font-black text-[#173D6E]">{numero.format(grupo.QUANTIDADE_BASE)}</td></tr>,
              ...grupo.SELECOES.map((selecao) => <tr key={`selecao-${selecao.ID_SELECAO}`} className="border-t border-[#DFE7ED] hover:bg-[#F6F9FB]"><td className="px-4 py-3 font-bold text-[#173D6E]">{selecao.NOME}</td><td className="px-4 py-3 text-[#607A96]">{selecao.SEQPRODUTOS.length ? selecao.SEQPRODUTOS.join(", ") : "Não vinculado"}</td>{PROJECAO_PECAS_CLASSES.map((classe) => <td key={classe} className="px-4 py-3 text-center font-bold text-[#526A80]">{numero.format(selecao.POR_CLASSIFICACAO[classe] || 0)}</td>)}<td className="px-4 py-3 text-right text-base font-black text-[#08734F]">{numero.format(selecao.QUANTIDADE_PROJETADA)}</td></tr>),
            ])}</tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(400px,0.85fr)]">
        <Card className="overflow-hidden border-[#CBD8E3] bg-white shadow-sm">
          <div className="border-b border-[#D5E0E9] px-5 py-4"><h2 className="font-black text-[#173D6E]">Matéria-prima disponível por corte</h2><p className="text-xs text-[#6B7F92]">Dados agrupados diretamente da VCGV_MATPRIMA_DISPONIVEL.</p></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-[#EAF1F6] text-[#36546F]"><tr>{["Data de abate", "SEQ produto", "Produto", "Quarteio", "Câmara", "Quantidade disponível", "Peso líquido"].map((item) => <th key={item} className="px-4 py-3 font-black uppercase">{item}</th>)}</tr></thead>
              <tbody>{projecao.ITENS.map((item) => <tr key={`${item.DTAABATE}-${item.SEQPRODUTO}-${item.QUARTEIO}-${item.SEQCAMARA ?? "sem-camara"}`} className="border-t border-[#D9E3EA] hover:bg-[#F4F8FB]"><td className="whitespace-nowrap px-4 py-3 font-black text-[#315F88]">{formatarData(item.DTAABATE)}</td><td className="px-4 py-3 font-black text-[#174A78]">{item.SEQPRODUTO}</td><td className="px-4 py-3 font-bold text-[#173D6E]">{item.PRODUTO}</td><td className="px-4 py-3 font-black text-[#0F766E]">{item.QUARTEIO}</td><td className="px-4 py-3 font-black text-[#315F88]">{item.CAMARA_REDUZIDA || item.CAMARA || (item.SEQCAMARA ? `Câmara ${item.SEQCAMARA}` : "Sem câmara")}</td><td className="px-4 py-3 text-base font-black text-[#173D6E]">{numero.format(item.QUANTIDADE_DISPONIVEL)}</td><td className="px-4 py-3 font-black text-[#173D6E]">{numero.format(item.PESO_LIQUIDO_DISPONIVEL)} kg</td></tr>)}</tbody>
            </table>
          </div>
        </Card>

        <Card className="border-[#CBD8E3] bg-white shadow-sm">
          <div className="border-b border-[#D5E0E9] px-5 py-4"><h2 className="flex items-center gap-2 font-black text-[#173D6E]"><BarChart3 className="h-5 w-5" />Classificação projetada</h2><p className="text-xs text-[#6B7F92]">{numero.format(projecao.TOTAL_ANIMAIS_CLASSIFICADOS)} de {numero.format(sequenciasConsultadas.length)} sequências encontradas na API Beef Quality para {datasAnalisadas.length > 1 ? `as ${datasAnalisadas.length} datas da câmara` : "a data selecionada"}.</p></div>
          <CardContent className="space-y-4 p-5">
            {projecao.CLASSIFICACOES.map((classe) => <div key={classe.CLASSE}><div className="mb-1.5 flex items-end justify-between gap-3"><div><p className="font-black text-[#173D6E]">{PROJECAO_PECAS_CLASSE_LABELS[classe.CLASSE as ProjecaoPecasClasse] || classe.CLASSE}</p><p className="text-[11px] text-[#6B7F92]">{classe.QUANTIDADE_HISTORICA} animais na base</p></div><div className="text-right"><p className="text-lg font-black text-[#0F766E]">{numero.format(classe.PERCENTUAL_MEDIO)}%</p><p className="text-[11px] font-bold text-[#526A80]">proj. {numero.format(classe.QUANTIDADE_PROJETADA)} cortes</p></div></div><div className="h-2.5 overflow-hidden rounded-full bg-[#E5EDF3]"><div className="h-full rounded-full bg-[#1D6A8D]" style={{ width: `${Math.min(100, classe.PERCENTUAL_MEDIO)}%` }} /></div></div>)}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

function formatarPercentualCobertura(valor: number) {
  return `${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(valor)}%`;
}

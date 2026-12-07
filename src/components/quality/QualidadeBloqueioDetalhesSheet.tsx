import { useEffect, useMemo, useState } from "react";
import {
  Barcode,
  Boxes,
  CalendarClock,
  Clock3,
  Factory,
  FileText,
  Loader2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { QualidadeBloqueioDetalhe } from "@/services/qualidade";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading: boolean;
  detalhe: QualidadeBloqueioDetalhe | null;
}

const formatDateTime = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";

const productionLabel = (value?: number | null) => {
  if (value === 1) return "Desossa";
  if (value === 3) return "Miúdos";
  return "Todas as produções";
};

export function QualidadeBloqueioDetalhesSheet({
  open,
  onOpenChange,
  loading,
  detalhe,
}: Props) {
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) setSearch("");
  }, [open, detalhe?.bloqueio.SEQBLOQUEIO]);

  const boxes = useMemo(() => {
    const term = search.replace(/\D/g, "");
    if (!term) return detalhe?.caixas || [];
    return (detalhe?.caixas || []).filter((item) =>
      item.CODBARRAINTERNO.includes(term),
    );
  }, [detalhe?.caixas, search]);

  const block = detalhe?.bloqueio;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l-[#B9CAD9] p-0 sm:max-w-xl"
        style={{ width: "min(100vw, 620px)", maxWidth: "620px" }}
      >
        <div className="border-b border-[#D5E0EA] bg-[#173D6E] px-5 py-5 pr-12 text-white sm:px-6">
          <SheetHeader className="text-left">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-white/10 p-2.5">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#BFD2E5]">
                  Detalhes do bloqueio
                </p>
                <SheetTitle className="text-2xl font-black text-white">
                  {block ? `Bloqueio #${block.SEQBLOQUEIO}` : "Carregando..."}
                </SheetTitle>
              </div>
            </div>
            <SheetDescription className="text-[#D9E6F1]">
              Confira a origem, o motivo e todas as caixas ainda retidas.
            </SheetDescription>
          </SheetHeader>
        </div>

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-[#173D6E]">
            <Loader2 className="mr-2 h-6 w-6 animate-spin" />
            <span className="font-bold">Buscando informações...</span>
          </div>
        ) : block ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 border-b border-[#D5E0EA] bg-[#F6F8FA] p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-2">
                <InfoCard
                  icon={Boxes}
                  label="Caixas retidas"
                  value={String(block.CAIXAS_BLOQUEADAS)}
                />
                <InfoCard
                  icon={Factory}
                  label="Produção"
                  value={productionLabel(block.FORMAPROGPRODUCAO)}
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <InfoLine
                  icon={CalendarClock}
                  label="Bloqueado em"
                  value={formatDateTime(block.DTAINCLUSAO)}
                />
                <InfoLine
                  icon={UserRound}
                  label="Responsável"
                  value={block.NOMEUSUARIO || "Não informado"}
                />
                <InfoLine
                  icon={Clock3}
                  label="Origem"
                  value={
                    block.ORIGEM === "P"
                      ? `${formatDateTime(block.DTAINICIO)} até ${formatDateTime(block.DTAFIM)}`
                      : "Leitura por código de barras"
                  }
                />
                <InfoLine
                  icon={ShieldCheck}
                  label="Tipo"
                  value={block.TIPO_BLOQUEIO}
                />
              </div>

              <div className="rounded-xl border border-[#CAD7E3] bg-white p-3">
                <div className="mb-1 flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#60758A]">
                  <FileText className="h-4 w-4" /> Motivo do bloqueio
                </div>
                <p className="text-sm font-semibold leading-relaxed text-[#173D6E]">
                  {block.MOTIVO}
                </p>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-black text-[#173D6E]">Caixas bloqueadas</h3>
                  <p className="text-xs font-semibold text-[#60758A]">
                    {boxes.length} de {detalhe.caixas.length} código(s)
                  </p>
                </div>
                <Badge className="bg-[#173D6E] hover:bg-[#173D6E]">
                  {detalhe.caixas.length}
                </Badge>
              </div>
              <div className="relative mb-3">
                <Barcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value.replace(/\D/g, ""))}
                  placeholder="Pesquisar código de barras"
                  inputMode="numeric"
                  className="h-11 rounded-xl pl-10"
                />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-[#D5E0EA] bg-[#F8FAFC]">
                {boxes.map((item, index) => (
                  <div
                    key={item.CODBARRAINTERNO}
                    className="flex items-center justify-between gap-3 border-b border-[#E2E8EE] bg-white px-3 py-3 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-black tracking-wide text-[#173D6E]">
                        {item.CODBARRAINTERNO}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-[#60758A]">
                        Produção: {formatDateTime(item.DTAHORAREGISTRO)} · {productionLabel(item.FORMAPROGPRODUCAO)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-black text-[#8295A7]">
                      {index + 1}
                    </span>
                  </div>
                ))}
                {!boxes.length && (
                  <div className="p-8 text-center text-sm font-semibold text-[#60758A]">
                    Nenhuma caixa corresponde à pesquisa.
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-center font-semibold text-[#60758A]">
            Não foi possível carregar os dados deste bloqueio.
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function InfoCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Boxes;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[#C5D4E1] bg-white p-3">
      <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wide text-[#60758A]">
        <Icon className="h-4 w-4 text-[#1B58A0]" /> {label}
      </div>
      <p className="mt-1 truncate text-lg font-black text-[#173D6E]" title={value}>
        {value}
      </p>
    </div>
  );
}

function InfoLine({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Boxes;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[#D5E0EA] bg-white p-3">
      <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wide text-[#60758A]">
        <Icon className="h-3.5 w-3.5 text-[#1B58A0]" /> {label}
      </p>
      <p className="mt-1 line-clamp-2 text-xs font-bold leading-relaxed text-[#173D6E]" title={value}>
        {value}
      </p>
    </div>
  );
}

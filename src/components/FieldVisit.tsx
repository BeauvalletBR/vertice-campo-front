import { useState, useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Navigation,
  MapPin,
  Loader2,
  CheckCircle2,
  Phone,
  User,
  FileText,
  Landmark,
  Search,
  UserPlus,
  X,
  CalendarClock,
  Plus,
  Building2,
  Calendar as CalendarIcon,
  AlertCircle,
  MapPinOff,
  RefreshCw,
  Maximize2,
  Eraser,    
  Check,
  ChevronRight,
  Camera, 
  ImageIcon, 
  Trash2, 
  ClipboardCheck 
} from "lucide-react";
import { api, searchPecuaristasAgendamento, type ApiRancher, type ApiAgendamento, type ApiUsuario } from "@/services/api";
import {
  buildRouteWithFinalAccess,
  calculateStraightLineDistanceKm,
} from "@/lib/geo-distance";
import { MapContainer, TileLayer, CircleMarker, Tooltip, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import SignatureCanvas from 'react-signature-canvas';

type Step = "idle" | "routing" | "form";

const CHECKLIST_TEMPLATE = [
  { id: 'c1_1', category: '1- MANEJO PRÉ ABATE', text: 'Horário de fechamento dos animais: preferência nas horas mais frescas do dia', severity: 'Menor' },
  { id: 'c1_2', category: '1- MANEJO PRÉ ABATE', text: 'Horário de pesagem e embarque nos horários mais frescos', severity: 'Menor' },
  { id: 'c1_3', category: '1- MANEJO PRÉ ABATE', text: 'Condições dos currais, tronco, cercas e porteiras em boas condições de uso', severity: 'Menor' },
  { id: 'c1_4', category: '1- MANEJO PRÉ ABATE', text: 'Condições do piso: deverá evitar quedas, escorregões e atolamentos', severity: 'Menor' },
  { id: 'c1_5', category: '1- MANEJO PRÉ ABATE', text: 'Rampa de embarque: preferencialmente cimentada, com inclinação adequada', severity: 'Menor' },
  { id: 'c1_6', category: '1- MANEJO PRÉ ABATE', text: 'O uso de bastões elétricos: deverá ser evitado', severity: 'Maior' },
  { id: 'c1_7', category: '1- MANEJO PRÉ ABATE', text: 'O uso de bastão perfurocortante (Ferrão): não deverá ser usado', severity: 'Crítico' },
  { id: 'c1_8', category: '1- MANEJO PRÉ ABATE', text: 'Gritos e ruídos: deverão ser moderados sem excessos', severity: 'Maior' },
  { id: 'c2_1', category: '2. SISTEMA DE CRIAÇÃO DOS ANIMAIS', text: 'Sistema Intensivo: as condições do local de manejo adequadas à finalidade', severity: 'Maior' },
  { id: 'c2_2', category: '2. SISTEMA DE CRIAÇÃO DOS ANIMAIS', text: 'Sistema Extensivo: manejo de forma tranquila (Bem Estar Animal)', severity: 'Maior' },
  { id: 'c2_3', category: '2. SISTEMA DE CRIAÇÃO DOS ANIMAIS', text: 'Sistema Semi Intensivo: etapas de manejo bem definidas e alimentação garantida', severity: 'Maior' },
  { id: 'c2_4', category: '2. SISTEMA DE CRIAÇÃO DOS ANIMAIS', text: 'A propriedade possui algum tipo de enriquecimento ambiental', severity: 'Obs' },
  { id: 'c3_1', category: '3. MANEJO SANITÁRIO', text: 'Animais fora do período de carência de medicamentos', severity: 'Crítico' },
  { id: 'c3_2', category: '3. MANEJO SANITÁRIO', text: 'Proibido uso de anabolizantes', severity: 'Crítico' },
  { id: 'c3_3', category: '3. MANEJO SANITÁRIO', text: 'Uso de antibióticos somente quando prescrito', severity: 'Crítico' },
  { id: 'c3_4', category: '3. MANEJO SANITÁRIO', text: 'Comprovantes de vacinas obrigatórias', severity: 'Maior' },
  { id: 'c3_5', category: '3. MANEJO SANITÁRIO', text: 'Vacinas não obrigatórias sob prescrição', severity: 'Crítico' },
  { id: 'c3_6', category: '3. MANEJO SANITÁRIO', text: 'Endoparasitas com acompanhamento técnico', severity: 'Menor' },
  { id: 'c3_7', category: '3. MANEJO SANITÁRIO', text: 'Ectoparasitas com acompanhamento técnico', severity: 'Menor' },
  { id: 'c4_1', category: '4. TIPO DE TRATO OFERECIDO', text: 'Armazenamento adequado', severity: 'Maior' },
  { id: 'c4_2', category: '4. TIPO DE TRATO OFERECIDO', text: 'Suplementação programada', severity: 'Maior' },
  { id: 'c4_3', category: '4. TIPO DE TRATO OFERECIDO', text: 'Comprovação da alimentação via notas', severity: 'Menor' },
  { id: 'c4_4', category: '4. TIPO DE TRATO OFERECIDO', text: 'Água limpa, abundante e renovada', severity: 'Crítico' },
  { id: 'c4_5', category: '4. TIPO DE TRATO OFERECIDO', text: 'Sem produtos de origem animal ou cama de frango', severity: 'Crítico' },
  { id: 'c5_1', category: '5. ORIGEM DO REBANHO', text: 'Comprovação de origem (GTA/DIA)', severity: 'Maior' },
  { id: 'c5_2', category: '5. ORIGEM DO REBANHO', text: 'Sistema de rastreabilidade na propriedade', severity: 'Maior' },
  { id: 'c6_1', category: '6. QUALIDADE DO REBANHO', text: 'Uniformidade de peso e genética', severity: 'Obs' },
  { id: 'c7_1', category: '7. ORIENTAÇÕES', text: 'Produtor orientado sobre Bem Estar Animal', severity: 'Maior' },
  { id: 'c7_2', category: '7. ORIENTAÇÕES', text: 'Produtor orientado sobre vacinação', severity: 'Maior' },
];

interface LoteForm {
  prazo_dias: string;
  quantidade_cabecas: string;
  sexo_animal: string;
  status_lote: string;
}

interface FormData {
  id_agendamento: string;
  cod_produtor: string;
  nome: string;
  ie: string;
  propriedade: string;
  car: string;
  municipio: string;
  telefone: string;
  melhorDiaContato: string;
  proprietario: string;
  tipoVisita: string;
  nomeRecebedor: string;
  cargoRecebedor: string;
  frigorificoCostume: string;
  cabecasAbatidasAno: string;
  tipoVenda: string;
  tipoAtividade: string;
  habilitacao: string;
  tipoTerminacao: string;
  
  lotes: LoteForm[];
  
  numAnimais: string; 
  dataVisita: string;
  visitante: string; 
  produtorAssinatura: string;
  observacoes: string;
  imagem: string; 
  checklist: Record<string, 'C' | 'NC' | 'NA' | null>;
  checklistObs: Record<string, string>;
  checklistFinalStatus: 'APROVADA' | 'REPROVADA' | null;
}

const EMPRESA_COORDS: [number, number] = [-16.3419669, -49.4708347]; 

const cityToRegionMap: Record<string, string> = {
  "GOIANIA": "RMG", "APARECIDA DE GOIANIA": "RMG", "TRINDADE": "RMG", "SENADOR CANEDO": "RMG", "INHUMAS": "RMG", "BELA VISTA DE GOIAS": "RMG", "NEROPOLIS": "RMG", "GUAPO": "RMG", "GOIANIRA": "RMG", "ABADIA DE GOIAS": "RMG", "SANTO ANTONIO DE GOIAS": "RMG", "HIDROLANDIA": "RMG", "BONFINOPOLIS": "RMG", "CALDAZINHA": "RMG", "TEREZOPOLIS DE GOIAS": "RMG", "BRAZABRANTES": "RMG", "CATURAI": "RMG", "DAMOLANDIA": "RMG", "ITAUCU": "RMG", "TAQUARAL DE GOIAS": "RMG", "NOVA VENEZA": "RMG", "GOIANAPOLIS": "RMG", "AVELINOPOLIS": "RMG", "ARAGOIANIA": "RMG",
  "ANAPOLIS": "RCG", "JARAGUA": "RCG", "CERES": "RCG", "RIALMA": "RCG", "RUBIATABA": "RCG", "ITAPACI": "RCG", "CARMO DO RIO VERDE": "RCG", "GOIANESIA": "RCG", "PIRENOPOLIS": "RCG", "CORUMBA DE GOIAS": "RCG", "COCALZINHO DE GOIAS": "RCG", "PETROLINA DE GOIAS": "RCG", "SANTA ISABEL": "RCG", "BARRO ALTO": "RCG", "VILA PROPICIO": "RCG", "CAMPO LIMPO DE GOIAS": "RCG", "OURO VERDE DE GOIAS": "RCG", "JESUPOLIS": "RCG", "SANTA ROSA DE GOIAS": "RCG", "HEITORAI": "RCG", "ITAGUARI": "RCG", "SANTA RITA DO NOVO DESTINO": "RCG", "ITAGUARU": "RCG", "SAO FRANCISCO DE GOIAS": "RCG", "URUANA": "RCG", "SAO PATRICIO": "RCG", "NOVA AMERICA": "RCG", "MORRO AGUDO DE GOIAS": "RCG",
  "LUZIANIA": "ENTORNO", "CRISTALINA": "ENTORNO", "FORMOSA": "ENTORNO", "SANTO ANTONIO DO DESCOBERTO": "ENTORNO", "PADRE BERNARDO": "ENTORNO", "CABECEIRAS": "ENTORNO", "ABADIANIA": "ENTORNO",
  "ITUMBIARA": "SUL", "MORRINHOS": "SUL", "CALDAS NOVAS": "SUL", "GOIATUBA": "SUL", "PIRACANJUBA": "SUL", "BURITI BLEGRE": "SUL", "RIO QUENTE": "SUL", "MARZAGAO": "SUL", "AGUA LIMPA": "SUL", "ALOANDIA": "SUL", "CROMINIA": "SUL", "MAIRIPOTABA": "SUL", "PONTALINA": "SUL", "VICENTINOPOLIS": "SUL", "EDEIA": "SUL", "EDEALINA": "SUL", "INACIOLANDIA": "SUL", "GOUVELANDIA": "SUL", "ITARUMA": "SUL", "PROFESSOR JAMIL": "SUL",
  "RIO VERDE": "SUDOESTE", "JATAI": "SUDOESTE", "MINEIROS": "SUDOESTE", "QUIRINOPOLIS": "SUDOESTE", "SANTA HELENA DE GOIAS": "SUDOESTE", "SAO SIMAO": "SUDOESTE", "ACREUNA": "SUDOESTE", "MONTIVIDIU": "SUDOESTE", "TURVELANDIA": "SUDOESTE", "CASTELANDIA": "SUDOESTE", "PARANAIGUARA": "SUDOESTE", "CACU": "SUDOESTE", "CACHOEIRA ALTA": "SUDOESTE", "PEROLANDIA": "SUDOESTE", "SANTA RITA DO ARAGUAIA": "SUDOESTE", "SANTO ANTONIO DA BARRA": "SUDOESTE",
  "CATALAO": "SUDESTE", "IPAMERI": "SUDESTE", "PIRES DO RIO": "SUDESTE", "SILVANIA": "SUDESTE", "VIANOPOLIS": "SUDESTE", "ORIZONA": "SUDESTE", "OUVIDOR": "SUDESTE", "TRES RANCHOS": "SUDESTE", "GOIANDIRA": "SUDESTE", "CUMARI": "SUDESTE", "ANHANGUERA": "SUDESTE", "DAVINOPOLIS": "SUDESTE", "CORUMBAIBA": "SUDESTE", "NOVA AURORA": "SUDESTE", "CAMPO ALEGRE DE GOIAS": "SUDESTE", "LEOPOLDO DE BULHOES": "SUDESTE", "GAMELEIRA DE GOIAS": "SUDESTE", "CRISTIANOPOLIS": "SUDESTE", "URUTAI": "SUDESTE", "PALMELO": "SUDESTE", "SANTA CRUZ DE GOIAS": "SUDESTE",
  "PORANGATU": "NORTE", "URUACU": "NORTE", "NIQUELANDIA": "NORTE", "MINACU": "NORTE", "CAMPINORTE": "NORTE", "MARA ROSA": "NORTE", "ALTO HORIZONTE": "NORTE", "NOVA IGUACU DE GOIAS": "NORTE", "CAMPINACU": "NORTE", "MUTUNOPOLIS": "NORTE", "ESTRELA DO NORTE": "NORTE", "SANTA TEREZA DE GOIAS": "NORTE", "TROMBAS": "NORTE", "FORMOSO": "NORTE", "SAO LUIZ DO NORTE": "NORTE", "GUARINOS": "NORTE", "PILAR DE GOIAS": "NORTE", "AMARALINA": "NORTE", "CAMPOS VERDES": "NORTE", "SANTA TEREZINHA DE GOIAS": "NORTE", "UIRAPURU": "NORTE", "HIDROLINA": "NORTE", "BONOPOLIS": "NORTE", "NOVO PLANALTO": "NORTE", "MONTIVIDIU DO NORTE": "NORTE",
  "POSSE": "NORDESTE", "CAMPOS BELOS": "NORDESTE", "SAO DOMINGOS": "NORDESTE", "ALTO PARAISO DE GOIAS": "NORDESTE", "CAVALCANTE": "NORDESTE", "IACIARA": "NORDESTE", "ALVORADA DO NORTE": "NORDESTE", "SIMOLANDIA": "NORDESTE", "FLORES DE GOIAS": "NORDESTE", "GUARANI DE GOIAS": "NORDESTE", "COLINAS DO SUL": "NORDESTE", "MONTE ALEGRE DE GOIAS": "NORDESTE", "SITIO D ABADIA": "NORDESTE",
  "IPORA": "OESTE", "SAO LUIS DE MONTES BELOS": "OESTE", "PIRANHAS": "OESTE", "CAIAPONIA": "OESTE", "ARAGARCAS": "OESTE", "JUSSARA": "OESTE", "FAZENDA NOVA": "OESTE", "ISRAELANDIA": "OESTE", "IVOLANDIA": "OESTE", "MOIPORA": "OESTE", "CACHOEIRA DE GOIAS": "OESTE", "AURILANDIA": "OESTE", "FIRMINOPOLIS": "OESTE", "TURVANIA": "OESTE", "PALMINOPOLIS": "OESTE", "CEZARINA": "OESTE", "INDIARA": "OESTE", "JANDAIA": "OESTE", "PARAUNA": "OESTE", "SAO JOAO DA PARAUNA": "OESTE", "BALIZA": "OESTE", "BOM JARDIM DE GOIAS": "OESTE", "ARENOPOLIS": "OESTE", "DIORAMA": "OESTE", "MONTES CLAROS DE GOIAS": "OESTE", "DOVERLANDIA": "OESTE", "CORREGO DO OURO": "OESTE", "PALMEIRAS DE GOIAS": "OESTE", "AMORINOPOLIS": "OESTE", "NAZARIO": "OESTE", "VARJAO": "OESTE", "PONTES E LACERDA": "OESTE", "SANTA BARBARA DE GOIAS": "OESTE", "NOVO BRASIL": "OESTE",
  "GOIAS": "NOROESTE", "ITABERAI": "NOROESTE", "ITAPURANGA": "NOROESTE", "ARUANA": "NOROESTE", "NOVA CRIXAS": "NOROESTE", "ARAGUAPAZ": "NOROESTE", "MOZARLANDIA": "NOROESTE", "CRIXAS": "NOROESTE", "SAO MIGUEL DO ARAGUAIA": "NOROESTE", "MUNDO NOVO": "NOROESTE", "MATRINCHA": "NOROESTE", "SANTA FE DE GOIAS": "NOROESTE", "BRITANIA": "NOROESTE", "FAINA": "NOROESTE", "ITAPIRAPUA": "NOROESTE", "SANCLERLANDIA": "NOROESTE", "BURITI DE GOIAS": "NOROESTE", "MOSSAMEDES": "NOROESTE", "ADELANDIA": "NOROESTE", "AMERICANO DO BRASIL": "NOROESTE", "ANICUNS": "NOROESTE", "CAMPESTRE DE GOIAS": "NOROESTE", "GUARAITA": "NOROESTE", "COCALINHO": "NOROESTE", "ARACU": "NOROESTE"
};

const mapCityToRegion = (city: string): string => {
  if (!city) return "OUTROS"; 
  const c = city.trim().toUpperCase();
  return cityToRegionMap[c] || "OUTROS"; 
};

const emptyForm = (today: string, userName : string): FormData => ({
  id_agendamento: "", cod_produtor: "",
  nome: "", ie: "", propriedade: "", car: "S", municipio: "", telefone: "",
  melhorDiaContato: "", proprietario: "", tipoVisita: "PROSPECÇÃO",
  nomeRecebedor: "", cargoRecebedor: "", frigorificoCostume: "", cabecasAbatidasAno: "", 
  tipoVenda: "", tipoAtividade: "", habilitacao: "", tipoTerminacao: "",
  
  lotes: [], 
  
  numAnimais: "", dataVisita: today, visitante: userName, produtorAssinatura: "",
  observacoes: "", 
  imagem: "",
  checklist: {},
  checklistObs: {}, 
  checklistFinalStatus: null
});

const MAX_CAPTURE_FILE_BYTES = 20 * 1024 * 1024;

const canvasToOptimizedDataUrl = (
  source: HTMLCanvasElement,
  maxWidth: number,
  maxHeight: number,
  quality = 0.8,
) => {
  const scale = Math.min(1, maxWidth / source.width, maxHeight / source.height);
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const target = document.createElement("canvas");
  target.width = width;
  target.height = height;

  const context = target.getContext("2d");
  if (!context) throw new Error("Não foi possível processar a imagem.");

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  const result = target.toDataURL("image/jpeg", quality);

  target.width = 1;
  target.height = 1;
  return result;
};

const optimizeCapturedImage = async (
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality = 0.78,
) => {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem válido.");
  }
  if (file.size > MAX_CAPTURE_FILE_BYTES) {
    throw new Error("A imagem é muito grande. Use uma foto de até 20 MB.");
  }

  const renderOptimized = (
    source: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
  ) => {
    const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Não foi possível processar a imagem.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);

    const result = canvas.toDataURL("image/jpeg", quality);
    canvas.width = 1;
    canvas.height = 1;
    return result;
  };

  if (typeof window.createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await window.createImageBitmap(file, {
        resizeWidth: maxWidth,
        resizeQuality: "high",
        imageOrientation: "from-image",
      });
      return renderOptimized(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap?.close();
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
      element.src = objectUrl;
    });
    const result = renderOptimized(image, image.naturalWidth, image.naturalHeight);
    image.src = "";
    return result;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

function RouteMapController({ routePath }: { routePath: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (routePath && routePath.length > 1) {
      const bounds = L.latLngBounds(routePath);
      map.fitBounds(bounds, { padding: [50, 50], animate: true, duration: 1.5 });
    } else if (routePath && routePath.length === 1) {
      map.flyTo(routePath[0], 13, { duration: 1.5 });
    } else {
      map.flyTo(EMPRESA_COORDS, 7, { duration: 1.5 });
    }
  }, [routePath, map]);
  return null;
}

export function FieldVisit() {
  const {user} = useAuth();
  const userName = user?.name || "COMPRADOR";
  
  const [step, setStep] = useState<Step>("idle");
  const [distance, setDistance] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  
  const [routePath, setRoutePath] = useState<[number, number][]>([]);
  const [routeAccessPath, setRouteAccessPath] = useState<[number, number][]>([]);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  
  const [isRealLocation, setIsRealLocation] = useState<boolean>(false);
  const [confirmSaveModal, setConfirmSaveModal] = useState<boolean>(false);
  const [confirmSkipChecklistModal, setConfirmSkipChecklistModal] = useState<boolean>(false); // 👇 NOVO ESTADO DO MODAL DE PULAR CHECKLIST 👇

  const [isSignatureFullscreen, setIsSignatureFullscreen] = useState<boolean>(false);
  const [isChecklistModalOpen, setIsChecklistModalOpen] = useState<boolean>(false);
  
  const [isStandaloneAuditFlow, setIsStandaloneAuditFlow] = useState<boolean>(false);
  const [isSimplifiedVisit, setIsSimplifiedVisit] = useState<boolean>(false);

  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ 
    width: typeof window !== 'undefined' ? Math.max(window.innerWidth, 300) : 300, 
    height: typeof window !== 'undefined' ? Math.max(window.innerHeight - 150, 200) : 300 
  });

  const getLocalYYYYMMDD = () => {
    const d = new Date();
    const tzOffset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffset).toISOString().split("T")[0];
  };

  const today = getLocalYYYYMMDD();
  const [form, setForm] = useState<FormData>(emptyForm(today, userName));

  const sigCanvas = useRef<SignatureCanvas>(null);
  const sigCanvasFullscreen = useRef<SignatureCanvas>(null); 
  
  const fileInputImageRef = useRef<HTMLInputElement>(null); 
  const fileInputSignatureRef = useRef<HTMLInputElement>(null); 

  const [dateStart, setDateStart] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split("T")[0];
  });
  const [dateEnd, setDateEnd] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() + 2, 0).toISOString().split("T")[0];
  });

  const [isManual, setIsManual] = useState(false);
  const [selectedRancher, setSelectedRancher] = useState<any | null>(null);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [modalSearchTerm, setModalSearchTerm] = useState("");

  const [apiRanchers, setApiRanchers] = useState<ApiRancher[]>([]);
  const [isLoadingRanchers, setIsLoadingRanchers] = useState(false);
  const [agendamentosPendentes, setAgendamentosPendentes] = useState<ApiAgendamento[]>([]);
  const [usuariosData, setUsuariosData] = useState<ApiUsuario[]>([]);
  const [isLoadingApi, setIsLoadingApi] = useState(false);

  const [openMapMenuId, setOpenMapMenuId] = useState<string | null>(null);
  
  const [agendamentoComprador, setAgendamentoComprador] = useState("");

  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: "success" | "error";
    onCloseAction?: () => void;
  } | null>(null);

  const isScheduled = !!form.id_agendamento;

  useEffect(() => {
    const loadApiData = async () => {
      setIsLoadingApi(true);
      try {
        const [agendamentosData, usersData] = await Promise.all([
          api.fetchAgendamentosPendentes().catch(() => []),
          api.getUsuarios().catch(() => [])
        ]);
        
        const validAgendamentos = Array.isArray(agendamentosData) ? agendamentosData : [];
        const pendentes = validAgendamentos.filter(ag => (ag.STATUS_AGENDAMENTO || "").toLowerCase() === 'pendente');
        
        setAgendamentosPendentes(pendentes);
        setUsuariosData(Array.isArray(usersData) ? usersData : []);

        if (pendentes.length > 0) {
          const oldestDate = pendentes.reduce((min, curr) => {
            if (!curr.DATA_AGENDADA) return min;
            const currentDate = String(curr.DATA_AGENDADA).split('T')[0];
            return currentDate < min ? currentDate : min;
          }, String(pendentes[0].DATA_AGENDADA).split('T')[0] || today);
          
          setDateStart(oldestDate); 
        }

      } catch (error) {
        console.error("Erro ao carregar dados:", error);
      }
      setIsLoadingApi(false);
    };
    loadApiData();
  }, [today]);

  useEffect(() => {
    if (!isSearchModalOpen) return;

    let active = true;
    const timer = window.setTimeout(() => {
      setIsLoadingRanchers(true);
      searchPecuaristasAgendamento(modalSearchTerm, 30)
        .then((ranchersData) => {
          if (active) setApiRanchers(ranchersData);
        })
        .catch(() => {
          if (active) toast.error("Não foi possível pesquisar os pecuaristas.");
        })
        .finally(() => {
          if (active) setIsLoadingRanchers(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isSearchModalOpen, modalSearchTerm]);

  useEffect(() => {
    if (isSignatureFullscreen) {
      const timer = setTimeout(() => {
        if (canvasWrapperRef.current) {
          setCanvasSize({
            width: Math.max(canvasWrapperRef.current.offsetWidth, 300),
            height: Math.max(canvasWrapperRef.current.offsetHeight, 200),
          });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isSignatureFullscreen]);

  const getNomeComprador = (id?: number) => {
    if (!id) return "NÃO DEFINIDO";
    const usuario = usuariosData.find(u => Number(u.SEQUSUARIO) === Number(id));
    return usuario ? usuario.CODUSUARIO : `ID: ${id}`;
  };

  const filteredRanchers = useMemo(() => {
    const term = modalSearchTerm.toLowerCase();
    if (!term) return apiRanchers.slice(0, 20); 
    return apiRanchers.filter(
      (r) => 
        (r.NOME_PRODUTOR?.toLowerCase() || "").includes(term) || 
        (r.MUNICIPIO?.toLowerCase() || "").includes(term) || 
        (r.NOME_FAZENDA?.toLowerCase() || "").includes(term)
    ).slice(0, 20);
  }, [modalSearchTerm, apiRanchers]);

  const uniqueAgendamentoCompradores = useMemo(() => {
    const compIds = agendamentosPendentes.map(ag => ag.ID_COMPRADOR).filter(Boolean);
    const uniqueIds = Array.from(new Set(compIds));
    return uniqueIds.map(id => ({
       id,
       nome: getNomeComprador(id as number)
    })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [agendamentosPendentes, usuariosData]);

  const filteredAgendamentos = useMemo(() => {
    return agendamentosPendentes.filter(ag => {
      if (user?.role !== "ADMIN" && String(ag.ID_COMPRADOR) !== String(user?.id)) {
        return false;
      }
      if (user?.role === "ADMIN" && agendamentoComprador && String(ag.ID_COMPRADOR) !== agendamentoComprador) {
        return false;
      }

      if (!ag.DATA_AGENDADA) return false;
      const dataStr = String(ag.DATA_AGENDADA).split("T")[0];
      return dataStr >= dateStart && dataStr <= dateEnd;
    });
  }, [dateStart, dateEnd, agendamentosPendentes, user?.id, user?.role, agendamentoComprador]);

  const fetchCityName = async (lat: number, lng: number) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
      const data = await res.json();
      const city = data.address?.city || data.address?.town || data.address?.village || data.address?.municipality;
      if (city) setForm(prev => ({ ...prev, municipio: String(city).toUpperCase() }));
    } catch (error) { }
  };

  const applyCalculatedRoute = (
    route: { geometry: { coordinates: [number, number][] }; distance: number },
    destination: [number, number],
  ) => {
    const routeWithAccess = buildRouteWithFinalAccess(
      route.geometry.coordinates,
      Number(route.distance),
      destination,
    );

    setRoutePath(routeWithAccess.roadPath);
    setRouteAccessPath(routeWithAccess.accessPath);
    setDistance(`${routeWithAccess.totalDistanceKm.toFixed(1)} km`);
  };

  const applyDirectRouteFallback = (destination: [number, number]) => {
    const directDistanceKm = calculateStraightLineDistanceKm(
      EMPRESA_COORDS,
      destination,
    );

    setRoutePath([]);
    setRouteAccessPath([EMPRESA_COORDS, destination]);
    setDistance(`${directDistanceKm.toFixed(1)} km`);
  };

  const executeFallbackLocation = (callback: () => void) => {
    setIsRealLocation(false); 
    const fallbackLat = -16.6868;
    const fallbackLng = -49.2643;
    setUserLocation([fallbackLat, fallbackLng]);
    
    callback();

    fetchCityName(fallbackLat, fallbackLng);
    
    fetch(`https://router.project-osrm.org/route/v1/driving/${EMPRESA_COORDS[1]},${EMPRESA_COORDS[0]};${fallbackLng},${fallbackLat}?overview=simplified&geometries=geojson`)
      .then(res => res.json())
      .then(data => {
        if (data.routes && data.routes.length > 0) {
          applyCalculatedRoute(data.routes[0], [fallbackLat, fallbackLng]);
        } else {
          applyDirectRouteFallback([fallbackLat, fallbackLng]);
        }
      })
      .catch(() => {
        applyDirectRouteFallback([fallbackLat, fallbackLng]);
      });
  };

  const fetchRealRouteAndLocation = (callback: () => void) => {
    try {
      if (!navigator.geolocation) return executeFallbackLocation(callback);
      
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setIsRealLocation(true); 
          const { latitude, longitude } = position.coords;
          setUserLocation([latitude, longitude]);
          callback();
          fetchCityName(latitude, longitude);
          fetch(`https://router.project-osrm.org/route/v1/driving/${EMPRESA_COORDS[1]},${EMPRESA_COORDS[0]};${longitude},${latitude}?overview=simplified&geometries=geojson`)
            .then(res => res.json())
            .then(data => {
              if (data.routes && data.routes.length > 0) {
                applyCalculatedRoute(data.routes[0], [latitude, longitude]);
              } else {
                applyDirectRouteFallback([latitude, longitude]);
              }
            })
            .catch(() => {
              applyDirectRouteFallback([latitude, longitude]);
            });
        },
        () => executeFallbackLocation(callback),
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 10000 } 
      );
    } catch (e) {
      executeFallbackLocation(callback);
    }
  };

  const resetRouteCalculation = () => {
    setDistance(null);
    setRoutePath([]);
    setRouteAccessPath([]);
  };

  const retryLocation = () => {
    resetRouteCalculation();
    setStep("routing");
    fetchRealRouteAndLocation(() => setStep("form"));
  };

  const startScheduledVisit = (ag: ApiAgendamento) => {
    setIsStandaloneAuditFlow(false);
    setIsSimplifiedVisit(false);
    resetRouteCalculation();
    setStep("routing");
    
    setSelectedRancher({
      NOME_PRODUTOR: ag.NOME_PRODUTOR,
      NOME_FAZENDA: ag.NOME_FAZENDA,
      MUNICIPIO: ag.MUNICIPIO,
      INSCRICAO: ag.INSCRICAO,
      DISTANCIA_CADASTRADA: ag.DISTANCIA_CADASTRADA 
    }); 
    
    setForm({
      ...emptyForm(today, userName),
      id_agendamento: String(ag.ID_AGENDAMENTO || ""),
      cod_produtor: String(ag.COD_PRODUTOR || ""),
      nome: ag.NOME_PRODUTOR || "",
      ie: ag.INSCRICAO || "",
      propriedade: ag.NOME_FAZENDA || "",
      car: ag.POSSUI_CAR === "S" ? "S" : "N",
      municipio: ag.MUNICIPIO || "",
      telefone: ag.NUMERO1 || "",
      proprietario: ag.NOME_PRODUTOR || "",
    });
    
    fetchRealRouteAndLocation(() => setStep("form"));
  };

  const startNewVisit = () => {
    setIsStandaloneAuditFlow(false);
    setIsSimplifiedVisit(false);
    resetRouteCalculation();
    setIsManual(false);
    setSelectedRancher(null);
    setForm(emptyForm(today, userName));
    setStep("routing");
    fetchRealRouteAndLocation(() => setStep("form"));
  };

  const startStandaloneAuditFlow = () => {
    setIsStandaloneAuditFlow(true);
    setIsSimplifiedVisit(false);
    setIsManual(false);
    setSelectedRancher(null);
    setForm(emptyForm(today, userName));
    setIsSearchModalOpen(true);
  };

  const selectRancher = (r: ApiRancher) => {
    setSelectedRancher(r);
    setIsSearchModalOpen(false);
    setModalSearchTerm("");
    setIsManual(false);
    
    setForm((prev) => ({
      ...prev, 
      cod_produtor: String(r.COD_PRODUTOR || ""),
      nome: r.NOME_PRODUTOR || "", 
      ie: r.INSCRICAO || "", 
      propriedade: r.NOME_FAZENDA || "", 
      car: r.POSSUI_CAR === "S" ? "S" : "N",
      municipio: r.MUNICIPIO || "", 
      telefone: r.NUMERO1 || "", 
      melhorDiaContato: "",
      proprietario: r.NOME_PRODUTOR || "", 
      tipoAtividade: "", 
      tipoTerminacao: "",
      tipoVenda: "",
      habilitacao: "",
      numAnimais: "",
      lotes: []
    }));

    if (isStandaloneAuditFlow) {
      setStep("form");
    }
  };

  const switchToManual = () => {
    setIsManual(true); setSelectedRancher(null); setForm(emptyForm(today, userName));
  };

  const switchToSearch = () => {
    setIsManual(false); setSelectedRancher(null); setForm(emptyForm(today, userName));
  };

  const updateField = (key: keyof FormData, value: any) => setForm(prev => ({ ...prev, [key]: value }));
  const formatToUpper = (val: any) => (val === null || val === undefined) ? "" : typeof val === 'string' ? val.trim().toUpperCase() : String(val).toUpperCase();

  const updateChecklistItem = (id: string, value: 'C' | 'NC' | 'NA') => {
    setForm(prev => ({
      ...prev,
      checklist: { ...prev.checklist, [id]: value }
    }));
  };

  const updateChecklistObs = (id: string, value: string) => {
    setForm(prev => ({
      ...prev,
      checklistObs: { ...prev.checklistObs, [id]: value }
    }));
  };

  const handleCaptureImagePhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const optimizedImage = await optimizeCapturedImage(file, 1600, 1600, 0.78);
      updateField("imagem", optimizedImage);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível processar a foto.");
    } finally {
      event.target.value = "";
    }
  };

  const clearCapturedPhoto = () => {
    updateField("imagem", "");
    if (fileInputImageRef.current) fileInputImageRef.current.value = "";
  };

  const handleCaptureSignaturePhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const optimizedImage = await optimizeCapturedImage(file, 1200, 700, 0.8);
      updateField("produtorAssinatura", optimizedImage);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível processar a assinatura.");
    } finally {
      event.target.value = "";
    }
  };

  const limparAssinatura = () => {
    sigCanvas.current?.clear();
    updateField("produtorAssinatura", "");
    if (fileInputSignatureRef.current) fileInputSignatureRef.current.value = "";
  };

  const limparAssinaturaModal = () => {
    if (sigCanvasFullscreen.current) {
      sigCanvasFullscreen.current.clear();
      updateField("produtorAssinatura", "");
    }
  };

  const salvarAssinaturaModal = () => {
    if (sigCanvasFullscreen.current && !sigCanvasFullscreen.current.isEmpty()) {
      const assinaturaImg = canvasToOptimizedDataUrl(sigCanvasFullscreen.current.getCanvas(), 1000, 450, 0.82);
      updateField("produtorAssinatura", assinaturaImg);
      setIsSignatureFullscreen(false);
    } else {
      toast.error("O quadro de assinatura está vazio.");
    }
  };
  
  const apagarAssinaturaSalva = () => {
    updateField("produtorAssinatura", "");
  }

  // 👇 NOVA LÓGICA DE VALIDAÇÃO COM CHECKLIST OPCIONAL 👇
  const validateAndProceed = () => {
    if (!distance) {
      toast.warning("Aguarde o cálculo da distância total até o GPS.");
      return;
    }

    const camposObrigatorios: { key: keyof FormData, label: string }[] = [
      { key: "nome", label: "Nome do Produtor" }, { key: "propriedade", label: "Propriedade" },
      { key: "telefone", label: "Telefone" }, { key: "melhorDiaContato", label: "Melhor dia de contato" },
      { key: "nomeRecebedor", label: "Nome de quem recebeu a visita" }, { key: "cargoRecebedor", label: "Cargo do Recebedor" },
      { key: "frigorificoCostume", label: "Frigorífico de Costume" }, { key: "cabecasAbatidasAno", label: "Qtd. cabeças abatidas/ano" },
      { key: "tipoVenda", label: "Tipo de Venda" }, { key: "tipoAtividade", label: "Tipo de Atividade" },
      { key: "tipoTerminacao", label: "Tipo de Terminação" }, { key: "habilitacao", label: "Habilitação" },
      { key: "numAnimais", label: "Nº de Animais na Propriedade" }
    ];

    const camposFaltando = camposObrigatorios.filter(campo => !form[campo.key] || String(form[campo.key]).trim() === "");

    if (camposFaltando.length >= 3) {
      setAlertModal({ isOpen: true, type: "error", title: "Campos Incompletos!", message: "Atenção: Você precisa preencher todos os dados obrigatórios do formulário antes de salvar." });
      return;
    } else if (camposFaltando.length > 0) {
      setAlertModal({ isOpen: true, type: "error", title: "Atenção!", message: `Falta preencher os seguintes campos: ${camposFaltando.map(c => c.label).join(" e ")}.` });
      return;
    }

    const errosLotes: string[] = [];
    form.lotes.forEach((lote, index) => {
      if (!String(lote.prazo_dias).trim() || !String(lote.quantidade_cabecas).trim()) {
        errosLotes.push(`Lote ${index + 1}`);
      }
    });

    if (errosLotes.length > 0) {
      setAlertModal({ 
        isOpen: true, 
        type: "error", 
        title: "Lote Inválido", 
        message: `Você adicionou os lotes: ${errosLotes.join(", ")}, mas deixou o número de dias ou a quantidade em branco.` 
      });
      return;
    }

    let assinaturaPronta = form.produtorAssinatura;
    
    if (sigCanvas.current && !sigCanvas.current.isEmpty() && !assinaturaPronta) {
       assinaturaPronta = canvasToOptimizedDataUrl(sigCanvas.current.getCanvas(), 1000, 450, 0.82);
       updateField("produtorAssinatura", assinaturaPronta);
    }

    if (!assinaturaPronta) {
      setAlertModal({ isOpen: true, type: "error", title: "Assinatura Pendente!", message: "O produtor ou recebedor precisa assinar a ficha da visita (ou enviar uma foto da assinatura)." });
      return;
    }

    // Se o checklist NÃO estiver preenchido, exibe o modal de confirmação para pular
    if (!form.checklistFinalStatus) {
      setConfirmSkipChecklistModal(true);
      return;
    }

    if (!isRealLocation) {
      setConfirmSaveModal(true);
      return;
    }

    executeSavePayload(assinaturaPronta);
  };

  const executeSaveStandaloneAudit = async () => {
    if (!form.checklistFinalStatus) {
      setAlertModal({ 
        isOpen: true, 
        type: "error", 
        title: "Conclusão Ausente!", 
        message: "Você deve selecionar se a propriedade foi APROVADA ou REPROVADA na conclusão técnica antes de salvar." 
      });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        cod_produtor: form.cod_produtor ? Number(form.cod_produtor) : null,
        propriedade: formatToUpper(form.propriedade),
        checklist_dados: form.checklist,
        checklist_obs: form.checklistObs,
        checklist_status: form.checklistFinalStatus
      };

      const result = await api.saveAuditoriaAvulsa(payload);
      if (result.success) {
        setAlertModal({ isOpen: true, type: "success", title: "Sucesso!", message: "A auditoria avulsa foi processada e salva no banco de dados." });
        setStep("idle");
        setForm(emptyForm(today, userName));
        setSelectedRancher(null);
        setIsStandaloneAuditFlow(false);
      } else {
        setAlertModal({ isOpen: true, type: "error", title: "Erro na Gravação", message: result.message || "Não foi possível registrar o checklist." });
      }
    } catch (e) {
      setAlertModal({ isOpen: true, type: "error", title: "Erro Crítico", message: "Falha na comunicação de rede com o servidor." });
    } finally {
      setSaving(false);
    }
  };

  const executeSaveSimplifiedVisit = async () => {
    if (!form.cod_produtor || !form.propriedade) {
      setAlertModal({
        isOpen: true,
        type: "error",
        title: "Selecione a fazenda",
        message: "Escolha a fazenda visitada antes de salvar o registro simplificado.",
      });
      return;
    }

    if (!isRealLocation || !userLocation) {
      setAlertModal({
        isOpen: true,
        type: "error",
        title: "Localização necessária",
        message: "Não foi possível coletar o GPS real. Ative a localização do celular e toque em tentar novamente.",
      });
      return;
    }

    if (!form.imagem) {
      setAlertModal({
        isOpen: true,
        type: "error",
        title: "Foto necessária",
        message: "Tire uma foto da propriedade para concluir a visita simplificada.",
      });
      return;
    }

    const routeDistance = distance
      ? Number.parseFloat(distance.replace(" km", ""))
      : Number.NaN;
    const simplifiedDistance = Number.isFinite(routeDistance)
      ? routeDistance
      : calculateStraightLineDistanceKm(EMPRESA_COORDS, userLocation);

    setSaving(true);
    try {
      const payload = {
        id_agendamento: form.id_agendamento || null,
        id_comprador: user?.id,
        cod_produtor: form.cod_produtor,
        dataVisita: form.dataVisita,
        gps_latitude: userLocation[0],
        gps_longitude: userLocation[1],
        distancia_percorrida_real: simplifiedDistance,
        tipoVisita: "VISITA SIMPLIFICADA",
        nome: formatToUpper(form.nome),
        propriedade: formatToUpper(form.propriedade),
        municipio: formatToUpper(form.municipio),
        regiao: formatToUpper(mapCityToRegion(form.municipio)),
        telefone: formatToUpper(form.telefone),
        car: formatToUpper(form.car),
        ie: formatToUpper(form.ie),
        inscricao: formatToUpper(form.ie),
        tipo_registro: "CADASTRADO",
        visitante: formatToUpper(form.visitante),
        imagem: form.imagem,
        observacoes: "REGISTRO SIMPLIFICADO COM FOTO E LOCALIZAÇÃO GPS.",
        lotes: [],
        checklist_dados: {},
        checklist_obs: {},
        checklist_status: null,
      };

      const result = await api.saveVisit(payload);
      if (!result.success) {
        setAlertModal({
          isOpen: true,
          type: "error",
          title: "Não foi possível salvar",
          message: result.message || "A visita simplificada não foi gravada. Tente novamente.",
        });
        return;
      }

      setAlertModal({
        isOpen: true,
        type: "success",
        title: "Visita simplificada salva",
        message: "A foto e a localização da fazenda foram registradas com sucesso.",
      });
      setAgendamentosPendentes((prev) =>
        prev.filter((ag) => String(ag.ID_AGENDAMENTO) !== String(form.id_agendamento)),
      );
      setStep("idle");
      resetRouteCalculation();
      setUserLocation(null);
      setIsRealLocation(false);
      setIsSimplifiedVisit(false);
      setForm(emptyForm(today, userName));
      setSelectedRancher(null);
      setIsManual(false);
    } catch (error) {
      setAlertModal({
        isOpen: true,
        type: "error",
        title: "Erro de comunicação",
        message: "Verifique sua internet e tente salvar novamente.",
      });
    } finally {
      setSaving(false);
    }
  };

  const executeSavePayload = async (assinaturaForcada?: string) => {
    const calculatedDistance = distance
      ? Number.parseFloat(distance.replace(" km", ""))
      : Number.NaN;
    if (!Number.isFinite(calculatedDistance)) {
      toast.error("A distância total ainda não foi calculada. Tente novamente.");
      return;
    }

    setConfirmSaveModal(false);
    setConfirmSkipChecklistModal(false);
    setSaving(true);
    try {
      const base64Assinatura = assinaturaForcada || form.produtorAssinatura;
      
      const lotesFormatados = form.lotes.map(l => ({
        prazo_dias: Number(l.prazo_dias),
        quantidade_cabecas: Number(l.quantidade_cabecas),
        sexo_animal: formatToUpper(l.sexo_animal),
        status_lote: formatToUpper(l.status_lote)
      }));

      const payload = {
        id_agendamento: form.id_agendamento, 
        cod_produtor: form.cod_produtor, 
        tipo_registro: form.cod_produtor ? "CADASTRADO" : "S_CADASTRO", 
        nome: formatToUpper(form.nome), 
        propriedade: formatToUpper(form.propriedade), 
        municipio: formatToUpper(form.municipio),
        regiao: formatToUpper(mapCityToRegion(form.municipio)), 
        telefone: formatToUpper(form.telefone), 
        car: formatToUpper(form.car), 
        ie: formatToUpper(form.ie),
        inscricao: formatToUpper(form.ie), 
        melhorDiaContato: formatToUpper(form.melhorDiaContato), 
        proprietario: formatToUpper(form.proprietario),
        tipoVisita: formatToUpper(form.tipoVisita), 
        nomeRecebedor: formatToUpper(form.nomeRecebedor), 
        cargoRecebedor: formatToUpper(form.cargoRecebedor),
        frigorificoCostume: formatToUpper(form.frigorificoCostume), 
        cabecasAbatidasAno: form.cabecasAbatidasAno, 
        tipoVenda: formatToUpper(form.tipoVenda),
        tipoAtividade: formatToUpper(form.tipoAtividade), 
        habilitacao: formatToUpper(form.habilitacao), 
        tipoTerminacao: formatToUpper(form.tipoTerminacao),
        numAnimais: form.numAnimais, 
        dataVisita: form.dataVisita, 
        visitante: formatToUpper(form.visitante), 
        
        produtorAssinatura: base64Assinatura, 
        observacoes: form.observacoes, 
        imagem: form.imagem,            
        
        gps_latitude: userLocation ? userLocation[0] : null, 
        gps_longitude: userLocation ? userLocation[1] : null,
        distancia_percorrida_real: calculatedDistance,
        distancia_real: calculatedDistance,
        
        distancia_sistema: selectedRancher ? Number(selectedRancher.DISTANCIA_CADASTRADA) || 0 : 0,
        
        id_comprador: (user as any)?.id, 
        lotes: lotesFormatados, 
        checklist_dados: form.checklist,
        checklist_obs: form.checklistObs, 
        checklist_status: form.checklistFinalStatus
      };

      const result = await api.saveVisit(payload);
      if (result.success) {
        setAlertModal({ isOpen: true, type: "success", title: "Sucesso!", message: "A visita foi salva e sincronizada com o banco de dados." });
        setStep("idle"); setDistance(null); setRoutePath([]); setRouteAccessPath([]); setUserLocation(null); setForm(emptyForm(today, userName)); setSelectedRancher(null); setIsManual(false);
        setIsRealLocation(false);
        setAgendamentosPendentes(prev => prev.filter(ag => String(ag.ID_AGENDAMENTO) !== String(form.id_agendamento)));
      } else {
        setAlertModal({ isOpen: true, type: "error", title: "Erro na Sincronização", message: "Ocorreu um problema ao enviar para o banco de dados. A visita NÃO foi salva." });
      }
    } catch (error) {
      setAlertModal({ isOpen: true, type: "error", title: "Erro Crítico", message: "Falha na comunicação com o sistema. Verifique sua internet e tente novamente." });
    } finally {
      setSaving(false);
    }
  };

  const getToggleClass = (currentValue: string, expectedValue: string) => 
    `py-3 rounded-lg font-bold text-[11px] sm:text-xs transition-all border shadow-sm ${currentValue.toUpperCase() === expectedValue.toUpperCase() ? "bg-primary border-primary text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700 hover:border-slate-300"}`;

  return (
    <div className="min-h-screen bg-slate-50 pb-24 relative font-sans">
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
        
        <div className={step === "form" && isStandaloneAuditFlow ? "max-w-4xl mx-auto w-full" : "grid grid-cols-1 lg:grid-cols-2 gap-8 relative items-start"}>
          <div className="flex flex-col gap-6 w-full">
            
            {step === "idle" && (
              <div className="space-y-6 animate-fade-in">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 border-b border-slate-200 pb-5">
                  <div>
                    <h1 className="text-3xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                      <Navigation className="w-8 h-8 text-primary" /> Minhas Visitas
                    </h1>
                    <p className="text-sm font-medium text-slate-500 mt-1">Sua agenda de prospecção e rota de campo.</p>
                  </div>
                  
                  <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-sm w-full sm:w-auto flex-wrap">
                    {user?.role === "ADMIN" && (
                      <div className="flex flex-col flex-1 sm:flex-initial min-w-[120px]">
                        <Label className="text-[10px] font-bold uppercase text-slate-400 mb-1">Comprador</Label>
                        <select 
                          className="h-9 text-xs font-bold bg-slate-50 border-slate-100 rounded-md px-2 focus:ring-1 focus:ring-primary uppercase text-slate-700"
                          value={agendamentoComprador}
                          onChange={(e) => setAgendamentoComprador(e.target.value)}
                        >
                          <option value="">TODOS</option>
                          {uniqueAgendamentoCompradores.map(c => (
                             <option key={c.id} value={String(c.id)}>{c.nome}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="flex flex-col flex-1 sm:flex-initial">
                      <Label className="text-[10px] font-bold uppercase text-slate-400 mb-1">Início</Label>
                      <Input type="date" value={dateStart} onChange={(e) => setDateStart(e.target.value)} className="h-9 text-xs font-bold bg-slate-50 border-slate-100" />
                    </div>
                    <div className="flex flex-col flex-1 sm:flex-initial">
                      <Label className="text-[10px] font-bold uppercase text-slate-400 mb-1">Fim</Label>
                      <Input type="date" value={dateEnd} onChange={(e) => setDateEnd(e.target.value)} className="h-9 text-xs font-bold bg-slate-50 border-slate-100" />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                      <CalendarClock className="w-5 h-5 text-primary" /> Agendamentos
                    </h2>
                    <span className="bg-primary/10 text-primary text-xs font-bold px-3 py-1 rounded-full">{isLoadingApi ? "..." : filteredAgendamentos.length} Pendentes</span>
                  </div>

                  {isLoadingApi ? (
                    <div className="flex justify-center p-12 bg-white rounded-xl border border-slate-200 shadow-sm"><Loader2 className="animate-spin text-primary w-8 h-8" /></div> 
                  ) : filteredAgendamentos.length === 0 ? (
                    <div className="text-center p-12 bg-white border border-slate-200 rounded-xl text-slate-400 shadow-sm">
                      <CalendarIcon className="w-10 h-10 mx-auto mb-3 opacity-20" />
                      <p className="text-sm font-bold">Nenhum agendamento pendente para este intervalo.</p>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {filteredAgendamentos.map((ag) => {
                        const agDateStr = ag.DATA_AGENDADA ? String(ag.DATA_AGENDADA).split('T')[0] : '';
                        const isAtrasada = agDateStr && agDateStr < today;
                        const isHoje = agDateStr === today;

                        let cardClass = "bg-white border border-slate-200 hover:border-primary/50 transition-all cursor-pointer shadow-sm hover:shadow-md group rounded-xl overflow-visible";
                        let badge = null;
                        let dateIconClass = "text-slate-500 bg-slate-50";

                        if (isAtrasada) {
                          cardClass = "bg-white border border-red-200 hover:border-red-400 transition-all cursor-pointer shadow-sm hover:shadow-md group rounded-xl overflow-visible";
                          badge = <span className="bg-red-50 text-red-600 border border-red-200 text-[10px] font-bold px-2 py-0.5 rounded uppercase">Atrasada</span>;
                          dateIconClass = "text-red-700 font-bold bg-red-50 border border-red-100";
                        } else if (isHoje) {
                          cardClass = "bg-white border border-blue-200 hover:border-blue-400 transition-all cursor-pointer shadow-sm hover:shadow-md group rounded-xl overflow-visible";
                          badge = <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold px-2 py-0.5 rounded uppercase">Hoje</span>;
                          dateIconClass = "text-blue-700 font-bold bg-blue-50 border border-blue-100";
                        }

                        const lat = (ag as any).LATITUDE || (ag as any).GPS_LATITUDE;
                        const lng = (ag as any).LONGITUDE || (ag as any).GPS_LONGITUDE;

                        return (
                          <Card
                            key={ag.ID_AGENDAMENTO}
                            className={`${cardClass} relative ${
                              openMapMenuId === String(ag.ID_AGENDAMENTO)
                                ? "z-[60]"
                                : "z-auto"
                            }`}
                            onClick={() => startScheduledVisit(ag)}
                          >
                            <CardContent className="p-0 flex items-stretch">
                              <div className={`w-2 shrink-0 transition-colors ${isAtrasada ? 'bg-red-500' : isHoje ? 'bg-blue-500' : 'bg-primary'}`} />
                              <div className="p-4 flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <h3 className="font-black text-slate-800 text-base uppercase">{ag.NOME_FAZENDA}</h3>
                                    {badge}
                                  </div>
                                  <p className="text-xs font-bold text-slate-500 uppercase">{ag.NOME_PRODUTOR}</p>
                                  
                                  <div className="flex items-center gap-2 pt-2 text-[11px] flex-wrap">
                                    <span className="flex items-center gap-1 font-bold text-slate-600 bg-slate-50 border border-slate-100 px-2 py-1 rounded-md uppercase">
                                      <MapPin className="w-3 h-3 text-slate-400" /> {ag.MUNICIPIO}
                                    </span>
                                    <span className={`flex items-center gap-1 px-2 py-1 rounded-md uppercase ${dateIconClass}`}>
                                      <CalendarClock className="w-3 h-3" /> {ag.DATA_AGENDADA ? new Date(String(ag.DATA_AGENDADA).split('T')[0] + "T12:00:00").toLocaleDateString("pt-BR") : ''}
                                    </span>
                                    <span className="flex items-center gap-1 font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md uppercase">
                                      <User className="w-3 h-3 text-slate-400" /> {getNomeComprador(ag.ID_COMPRADOR)}
                                    </span>
                                  </div>
                                </div>
                                
                                <div className="flex items-center gap-2 mt-2 sm:mt-0 justify-end">
                                  
                                  <div className="relative">
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      disabled={!lat || !lng}
                                      className={`w-10 h-10 rounded-full shrink-0 shadow-sm transition-colors ${
                                        lat && lng
                                          ? "bg-blue-50 border-blue-200 hover:bg-blue-600 hover:border-blue-600 text-blue-600 hover:text-white cursor-pointer"
                                          : "bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed"
                                      }`}
                                      onClick={(e) => {
                                        e.stopPropagation();

                                        if (lat && lng) {
                                          setOpenMapMenuId(
                                            openMapMenuId === String(ag.ID_AGENDAMENTO)
                                              ? null
                                              : String(ag.ID_AGENDAMENTO)
                                          );
                                        }
                                      }}
                                      title={
                                        lat && lng
                                          ? "Abrir navegador GPS"
                                          : "Produtor sem GPS cadastrado"
                                      }
                                    >
                                      {lat && lng ? (
                                        <MapPin className="w-5 h-5" />
                                      ) : (
                                        <MapPinOff className="w-5 h-5" />
                                      )}
                                    </Button>

                                    {openMapMenuId === String(ag.ID_AGENDAMENTO) && lat && lng && (
                                      <>
                                        <div
                                          className="fixed inset-0 z-[60]"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMapMenuId(null);
                                          }}
                                        />

                                        <div
                                          className="absolute bottom-full right-0 mb-2 z-[70] w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl flex flex-col gap-1 animate-in fade-in slide-in-from-bottom-2"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="justify-start text-xs font-bold text-slate-700 hover:bg-slate-100"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              window.open(
                                                `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
                                                "_blank",
                                                "noopener,noreferrer"
                                              );
                                              setOpenMapMenuId(null);
                                            }}
                                          >
                                            🗺️ Google Maps
                                          </Button>

                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="justify-start text-xs font-bold text-slate-700 hover:bg-slate-100"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              window.open(
                                                `https://www.waze.com/ul?ll=${lat},${lng}&navigate=yes`,
                                                "_blank",
                                                "noopener,noreferrer"
                                              );
                                              setOpenMapMenuId(null);
                                            }}
                                          >
                                            🚙 Waze
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>

                                  <div className="hidden sm:flex shrink-0 w-10 h-10 rounded-full bg-slate-50 border border-slate-100 items-center justify-center group-hover:bg-primary group-hover:border-primary transition-colors">
                                    <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-white" />
                                  </div>

                                </div>

                              </div>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
                
                <div className="pt-2 flex flex-col sm:flex-row gap-3">
                  <Button className="flex-1 bg-white border-2 border-primary text-primary hover:bg-primary/5 font-bold shadow-sm h-14 rounded-xl" onClick={startNewVisit}>
                    <Plus className="w-5 h-5 mr-2" /> INICIAR VISITA AVULSA
                  </Button>
                </div>
              </div>
            )}

            {step === "routing" && (
              <Card className="text-center py-32 animate-fade-in border-none shadow-sm bg-white rounded-2xl">
                <CardContent>
                  <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Loader2 className="w-10 h-10 text-primary animate-spin" />
                  </div>
                  <h2 className="text-xl font-bold text-slate-800">Traçando Rota Real...</h2>
                  <p className="text-sm font-medium text-slate-500 mt-2">Buscando sua localização GPS e mapeando a logística.</p>
                </CardContent>
              </Card>
            )}

            {step === "form" && (
              <div className="space-y-6 animate-fade-in pb-10">
                
                <div className="flex flex-col gap-3 bg-white p-4 rounded-xl shadow-sm border border-slate-200 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-black text-slate-800 flex items-center gap-2">
                      {isStandaloneAuditFlow ? (
                        <ClipboardCheck className="w-5 h-5 text-emerald-600" />
                      ) : isSimplifiedVisit ? (
                        <Camera className="w-5 h-5 text-blue-700" />
                      ) : (
                        <FileText className="w-5 h-5 text-primary" />
                      )}
                      {isStandaloneAuditFlow
                        ? "Auditoria Técnica Avulsa"
                        : isSimplifiedVisit
                          ? "Visita simplificada"
                          : "Formulário de Campo"}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isStandaloneAuditFlow && (
                      <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className={`h-8 px-3 text-[11px] font-black ${!isSimplifiedVisit ? "bg-white text-primary shadow-sm hover:bg-white" : "text-slate-500"}`}
                          onClick={() => setIsSimplifiedVisit(false)}
                        >
                          <FileText className="mr-1.5 h-3.5 w-3.5" /> COMPLETA
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className={`h-8 px-3 text-[11px] font-black ${isSimplifiedVisit ? "bg-blue-700 text-white shadow-sm hover:bg-blue-800 hover:text-white" : "text-slate-500"}`}
                          onClick={() => setIsSimplifiedVisit(true)}
                        >
                          <Camera className="mr-1.5 h-3.5 w-3.5" /> SIMPLIFICADA
                        </Button>
                      </div>
                    )}
                    {isStandaloneAuditFlow && (
                      <Button variant="outline" size="sm" className="font-bold border-slate-200 text-slate-600 h-9" onClick={() => { setStep("idle"); setIsStandaloneAuditFlow(false); setSelectedRancher(null); }}>
                        VOLTAR
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="text-slate-500 hover:bg-slate-100 font-bold" onClick={() => { setStep("idle"); resetRouteCalculation(); setUserLocation(null); setIsRealLocation(false); setIsStandaloneAuditFlow(false); setIsSimplifiedVisit(false); }}>
                      <X className="w-4 h-4 mr-1" /> FECHAR
                    </Button>
                  </div>
                </div>

                {isStandaloneAuditFlow ? (
                  <div className="space-y-6">
                    <Card className="border border-slate-200 shadow-sm bg-white rounded-xl">
                      <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-5">
                        <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                          <User className="w-4 h-4 text-emerald-600" /> Identificação da Propriedade Avaliada
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-5 space-y-4">
                        {selectedRancher && (
                          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 animate-in fade-in">
                            <div className="flex items-center gap-2 mb-1">
                              <CheckCircle2 className="w-5 h-5 text-blue-600" />
                              <span className="text-sm font-black text-blue-900 uppercase">{selectedRancher.NOME_PRODUTOR || selectedRancher.nome}</span>
                            </div>
                            <p className="text-xs font-bold text-blue-700/70 uppercase ml-7">{selectedRancher.NOME_FAZENDA || selectedRancher.propriedade} • {selectedRancher.MUNICIPIO || selectedRancher.municipio}</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <div className="space-y-6 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                      <CardDescription className="text-slate-500 font-bold text-xs uppercase mb-2">Responda as notas de conformidade (C, NC, NA) e preencha as observações por linha.</CardDescription>
                      
                      {Array.from(new Set(CHECKLIST_TEMPLATE.map(q => q.category))).map(category => (
                        <div key={category} className="space-y-3">
                          <h3 className="text-sm font-black text-slate-800 border-b border-slate-300 pb-2 uppercase tracking-widest">{category}</h3>
                          
                          {CHECKLIST_TEMPLATE.filter(q => q.category === category).map(q => {
                            const answer = form.checklist[q.id];
                            const obs = form.checklistObs[q.id] || "";
                            return (
                              <div key={q.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                                <div className="flex-1 pr-4">
                                  <p className="text-sm font-bold text-slate-700 leading-snug">{q.text}</p>
                                  <span className="text-[10px] font-bold text-slate-400 uppercase mt-1 inline-block bg-slate-100 px-2 py-0.5 rounded">Risco: {q.severity}</span>
                                </div>
                                
                                <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                                  <div className="flex bg-slate-100 p-1 rounded-lg gap-1 h-12">
                                    <button type="button" className={`w-12 sm:w-14 rounded-md font-black text-sm transition-all border ${answer === 'C' ? 'bg-emerald-500 text-white border-emerald-600 shadow-md scale-105' : 'bg-transparent text-slate-500 border-transparent hover:bg-slate-200'}`} onClick={() => updateChecklistItem(q.id, 'C')}>C</button>
                                    <button type="button" className={`w-12 sm:w-14 rounded-md font-black text-sm transition-all border ${answer === 'NC' ? 'bg-red-500 text-white border-red-600 shadow-md scale-105' : 'bg-transparent text-slate-500 border-transparent hover:bg-slate-200'}`} onClick={() => updateChecklistItem(q.id, 'NC')}>NC</button>
                                    <button type="button" className={`w-12 sm:w-14 rounded-md font-black text-sm transition-all border ${answer === 'NA' ? 'bg-slate-600 text-white border-slate-700 shadow-md scale-105' : 'bg-transparent text-slate-500 border-transparent hover:bg-slate-200'}`} onClick={() => updateChecklistItem(q.id, 'NA')}>NA</button>
                                  </div>
                                  <Input placeholder="Observação..." className="h-12 w-full sm:w-48 bg-slate-50 border-slate-200 text-xs font-bold text-slate-700 uppercase" value={obs} onChange={(e) => updateChecklistObs(q.id, e.target.value)} />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ))}

                      <div className="pt-6 border-t-2 border-slate-200 border-dashed">
                        <h3 className="text-sm font-black text-slate-800 mb-4 uppercase tracking-widest text-center">Conclusão da Auditoria</h3>
                        <div className="flex flex-col sm:flex-row gap-4 justify-center max-w-lg mx-auto">
                          <button type="button" className={`flex-1 py-4 rounded-xl font-black text-lg transition-all border-2 flex items-center justify-center gap-2 ${form.checklistFinalStatus === 'APROVADA' ? 'bg-emerald-50 text-emerald-700 border-emerald-500 shadow-md' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50'}`} onClick={() => updateField("checklistFinalStatus", "APROVADA")}><CheckCircle2 className="w-6 h-6" /> FAZENDA APROVADA</button>
                          <button type="button" className={`flex-1 py-4 rounded-xl font-black text-lg transition-all border-2 flex items-center justify-center gap-2 ${form.checklistFinalStatus === 'REPROVADA' ? 'bg-red-50 text-red-700 border-red-500 shadow-md' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50'}`} onClick={() => updateField("checklistFinalStatus", "REPROVADA")}><X className="w-6 h-6" /> FAZENDA REPROVADA</button>
                        </div>
                      </div>
                    </div>

                    <Button 
                      className="w-full h-16 text-lg font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-xl shadow-emerald-600/20 rounded-xl tracking-wide transition-all active:scale-[0.98]" 
                      onClick={executeSaveStandaloneAudit} 
                      disabled={saving}
                    >
                      {saving ? <><Loader2 className="w-6 h-6 animate-spin mr-3" /> SALVANDO NO SISTEMA...</> : "SALVAR AUDITORIA AVULSA"}
                    </Button>
                  </div>
                ) : isSimplifiedVisit ? (
                  <div className="space-y-5">
                    <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-5 shadow-sm">
                      <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
                          <Camera className="h-5 w-5" />
                        </div>
                        <div>
                          <h3 className="font-black text-blue-950">Registro rápido da visita</h3>
                          <p className="mt-1 text-sm font-medium leading-relaxed text-blue-900/70">
                            Confirme a fazenda, aguarde o GPS e tire uma foto. Nenhum outro campo do formulário completo será exigido.
                          </p>
                        </div>
                      </div>
                    </div>

                    <Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                      <CardHeader className="border-b border-slate-100 bg-slate-50 px-5 py-3">
                        <CardTitle className="flex items-center gap-2 text-sm font-bold text-slate-700">
                          <Building2 className="h-4 w-4 text-primary" /> Fazenda visitada
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-5">
                        {form.cod_produtor && form.propriedade ? (
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                <p className="truncate text-sm font-black uppercase text-slate-900">{form.propriedade}</p>
                              </div>
                              <p className="ml-7 mt-1 truncate text-xs font-bold uppercase text-slate-500">{form.nome}</p>
                              <p className="ml-7 mt-1 flex items-center gap-1 text-xs font-semibold uppercase text-slate-400">
                                <MapPin className="h-3.5 w-3.5" /> {form.municipio || "Município não informado"}
                              </p>
                            </div>
                            {!isScheduled && (
                              <Button
                                type="button"
                                variant="outline"
                                className="h-10 shrink-0 border-slate-200 font-bold text-slate-600"
                                onClick={() => setIsSearchModalOpen(true)}
                              >
                                <Search className="mr-2 h-4 w-4" /> TROCAR FAZENDA
                              </Button>
                            )}
                          </div>
                        ) : (
                          <Button
                            type="button"
                            className="h-12 w-full bg-slate-800 font-black text-white hover:bg-slate-900"
                            onClick={() => setIsSearchModalOpen(true)}
                          >
                            <Search className="mr-2 h-5 w-5" /> SELECIONAR FAZENDA
                          </Button>
                        )}
                      </CardContent>
                    </Card>

                    <Card className={`rounded-xl border shadow-sm ${isRealLocation ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
                      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          {isRealLocation ? (
                            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                          ) : (
                            <MapPinOff className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
                          )}
                          <div>
                            <p className={`text-sm font-black ${isRealLocation ? "text-emerald-900" : "text-amber-900"}`}>
                              {isRealLocation ? "Localização coletada" : "GPS real não coletado"}
                            </p>
                            {isRealLocation && userLocation ? (
                              <p className="mt-1 font-mono text-xs font-bold text-emerald-800/70">
                                {userLocation[0].toFixed(6)}, {userLocation[1].toFixed(6)}
                              </p>
                            ) : (
                              <p className="mt-1 text-xs font-semibold text-amber-800/80">
                                Ative a localização do aparelho para salvar a visita.
                              </p>
                            )}
                          </div>
                        </div>
                        {!isRealLocation && (
                          <Button
                            type="button"
                            variant="outline"
                            className="h-10 shrink-0 border-amber-300 bg-white font-bold text-amber-900 hover:bg-amber-100"
                            onClick={retryLocation}
                          >
                            <RefreshCw className="mr-2 h-4 w-4" /> TENTAR NOVAMENTE
                          </Button>
                        )}
                      </CardContent>
                    </Card>

                    <Card className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                      <CardHeader className="border-b border-slate-100 bg-slate-50 px-5 py-3">
                        <CardTitle className="flex items-center gap-2 text-sm font-bold text-slate-700">
                          <Camera className="h-4 w-4 text-blue-700" /> Foto da propriedade <span className="text-red-600">*</span>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-5">
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          ref={fileInputImageRef}
                          onChange={handleCaptureImagePhoto}
                        />
                        {form.imagem ? (
                          <div className="space-y-4">
                            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                              <img src={form.imagem} alt="Foto da visita simplificada" className="h-56 w-full object-cover sm:h-72" />
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="h-11 border-blue-200 font-bold text-blue-700"
                                onClick={() => {
                                  fileInputImageRef.current?.setAttribute("capture", "environment");
                                  fileInputImageRef.current?.click();
                                }}
                              >
                                <Camera className="mr-2 h-4 w-4" /> TIRAR OUTRA FOTO
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                className="h-11 border-red-200 font-bold text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={clearCapturedPhoto}
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> EXCLUIR FOTO
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Button
                              type="button"
                              className="h-14 bg-blue-700 font-black text-white hover:bg-blue-800"
                              onClick={() => {
                                fileInputImageRef.current?.setAttribute("capture", "environment");
                                fileInputImageRef.current?.click();
                              }}
                            >
                              <Camera className="mr-2 h-5 w-5" /> TIRAR FOTO AGORA
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-14 border-slate-200 font-bold text-slate-600"
                              onClick={() => {
                                fileInputImageRef.current?.removeAttribute("capture");
                                fileInputImageRef.current?.click();
                              }}
                            >
                              <ImageIcon className="mr-2 h-5 w-5" /> ESCOLHER DA GALERIA
                            </Button>
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <Button
                      type="button"
                      className="h-16 w-full rounded-xl bg-blue-700 text-base font-black text-white shadow-lg shadow-blue-700/20 hover:bg-blue-800"
                      onClick={executeSaveSimplifiedVisit}
                      disabled={saving || !form.cod_produtor || !form.imagem || !isRealLocation}
                    >
                      {saving ? (
                        <><Loader2 className="mr-3 h-5 w-5 animate-spin" /> SALVANDO VISITA...</>
                      ) : (
                        <><CheckCircle2 className="mr-3 h-5 w-5" /> SALVAR FOTO E LOCALIZAÇÃO</>
                      )}
                    </Button>
                  </div>
                ) : (
                  <>
                    {/* FLUXO ORIGINAL DE VISITA DE CAMPO */}
                    {!isStandaloneAuditFlow && (
                      <>
                        {isRealLocation ? (
                          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-3 shadow-sm animate-in fade-in">
                            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                            <div>
                              <p className="text-sm font-bold">Sinal de GPS Conectado</p>
                              <p className="text-xs font-medium opacity-80 mt-0.5">Sua posição exata está sendo usada para o cálculo de frete.</p>
                            </div>
                          </div>
                        ) : (
                          <div className="bg-red-50 border border-red-200 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm animate-in fade-in">
                            <div className="flex items-center gap-3 text-red-800">
                              <MapPinOff className="w-6 h-6 text-red-600 shrink-0" />
                              <div>
                                <p className="text-sm font-bold">GPS Não Coletado</p>
                                <p className="text-xs font-medium opacity-80 mt-0.5">O navegador bloqueou ou não há sinal. Usando simulação.</p>
                              </div>
                            </div>
                            <Button size="sm" variant="destructive" className="shrink-0 h-10 font-bold shadow-sm rounded-lg" onClick={retryLocation}>
                              <RefreshCw className="w-4 h-4 mr-2" /> RECONECTAR
                            </Button>
                          </div>
                        )}

                        <Card className="border border-slate-200 shadow-sm bg-white rounded-xl overflow-hidden">
                          <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-5">
                            <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                              <Navigation className="w-4 h-4 text-primary" /> Rota & Distância
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="p-5">
                            <div className="flex justify-between items-end mb-4">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Distância Oficial (Ida)</span>
                              <span className="text-2xl font-black text-slate-800 tabular-nums">{distance || "Calculando..."}</span>
                            </div>
                            {routeAccessPath.length > 1 && (
                              <p className="mb-3 text-[10px] font-bold text-amber-700">
                                O total inclui o acesso tracejado até o GPS exato.
                              </p>
                            )}
                            <div className="h-16 bg-slate-50 rounded-lg flex items-center justify-center border border-slate-200 relative overflow-hidden px-10">
                              <div className="h-1 bg-slate-200 w-full rounded-full" />
                              <div className="absolute left-6 flex flex-col items-center">
                                <Building2 className="w-5 h-5 text-slate-400 bg-white" />
                              </div>
                              <div className="absolute right-6 flex flex-col items-center">
                                <MapPin className="w-5 h-5 text-primary bg-white" />
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </>
                    )}

                    <Card className="border border-slate-200 shadow-sm bg-white rounded-xl">
                      <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-5">
                        <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                          <User className="w-4 h-4 text-primary" /> A. Identificação do Pecuarista
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-5 p-5">
                        {!isScheduled && (
                          <>
                            <div className="flex gap-2">
                              <Button variant={!isManual ? "default" : "outline"} size="sm" onClick={switchToSearch} className={`flex-1 h-10 text-xs ${!isManual ? 'bg-slate-800 text-white hover:bg-slate-700 shadow-sm' : 'font-bold text-slate-500 border-slate-200'}`}>
                                <Search className="w-3.5 h-3.5 mr-1.5" /> Buscar na Base
                              </Button>
                              <Button variant={isManual ? "default" : "outline"} size="sm" onClick={switchToManual} className={`flex-1 h-10 text-xs ${isManual ? 'bg-slate-800 text-white hover:bg-slate-700 shadow-sm' : 'font-bold text-slate-500 border-slate-200'}`}>
                                <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Digitar Manual
                              </Button>
                            </div>
                            {!isManual && (
                              <Button className={`w-full h-12 flex justify-start items-center transition-colors shadow-sm border border-slate-200 rounded-lg ${selectedRancher ? "bg-slate-50 text-slate-700 hover:bg-slate-100" : "bg-white text-slate-500 hover:bg-slate-50 hover:text-primary hover:border-primary"}`} onClick={() => setIsSearchModalOpen(true)}>
                                <Search className={`w-5 h-5 mr-3 ${selectedRancher ? 'text-slate-400' : 'text-primary'}`} />
                                <span className="font-bold text-sm">{selectedRancher ? "Trocar pecuarista selecionado..." : "Clique para pesquisar no ERP..."}</span>
                              </Button>
                            )}
                          </>
                        )}

                        <div className="border-t border-slate-100 pt-5">
                          <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-3">Qual a natureza desta visita?</Label>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {["PROSPECÇÃO", "REATIVAÇÃO", "OBRIGATÓRIA", "ACOMP. EMBARQUE", "CORTESIA"].map((t) => (
                              <button key={t} type="button" onClick={() => updateField("tipoVisita", t)} className={getToggleClass(form.tipoVisita, t)}>{t}</button>
                            ))}
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="border border-slate-200 shadow-sm bg-white rounded-xl">
                      <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-5">
                        <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-primary" /> B. Dados e Contato
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4 p-5">
                        <FieldInput label="Nome do Produtor" placeholder="Nome do proprietário/empresa" value={form.nome} onChange={(v) => updateField("nome", v)} />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FieldInput label="Propriedade" placeholder="Ex: Fazenda Santa Fé" value={form.propriedade} onChange={(v) => updateField("propriedade", v)} />
                          <FieldInput label="Município" placeholder="Ex: Goiânia" value={form.municipio} onChange={(v) => updateField("municipio", v)} />
                        </div>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FieldInput label="I.E. (Inscrição Estadual)" placeholder="0000000" value={form.ie} onChange={(v) => updateField("ie", v)} inputMode="numeric" />
                          <div className="space-y-1.5">
                            <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Possui CAR?</Label>
                            <div className="flex gap-2">
                              <button type="button" onClick={() => updateField("car", "S")} className={`flex-1 py-3 rounded-lg font-bold text-sm transition-all border shadow-sm ${form.car.toUpperCase() === "S" ? "bg-primary border-primary text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>SIM</button>
                              <button type="button" onClick={() => updateField("car", "N")} className={`flex-1 py-3 rounded-lg font-bold text-sm transition-all border shadow-sm ${form.car.toUpperCase() === "N" ? "bg-slate-800 border-slate-800 text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>NÃO</button>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-4 mt-2">
                          <FieldInput label="Telefone" placeholder="(62) 90000-0000" type="tel" value={form.telefone} onChange={(v) => updateField("telefone", v)} icon={<Phone className="w-4 h-4" />} />
                          <div className="space-y-1.5">
                            <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Melhor dia p/ ligar</Label>
                            <select className="flex h-12 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700 shadow-sm focus:outline-none focus:border-primary uppercase" value={form.melhorDiaContato} onChange={(e) => updateField("melhorDiaContato", e.target.value)}>
                              <option value="">Selecione...</option><option value="SEGUNDA-FEIRA">Segunda-feira</option><option value="TERCA-FEIRA">Terça-feira</option><option value="QUARTA-FEIRA">Quarta-feira</option><option value="QUINTA-FEIRA">Quinta-feira</option><option value="SEXTA-FEIRA">Sexta-feira</option><option value="SABADO">Sábado</option><option value="DOMINGO">Domingo</option>
                            </select>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100 mt-2">
                          <FieldInput label="Nome (Quem recebeu a visita)" placeholder="Ex: José Silva" value={form.nomeRecebedor} onChange={(v) => updateField("nomeRecebedor", v)} />
                          <FieldInput label="Cargo do Recebedor" placeholder="Ex: Gerente, Capataz" value={form.cargoRecebedor} onChange={(v) => updateField("cargoRecebedor", v)} />
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="border border-slate-200 shadow-sm bg-white rounded-xl">
                      <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-5">
                        <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                          <Landmark className="w-4 h-4 text-primary" /> C. Detalhes Comerciais
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-6 p-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Frigorífico Costumaz</Label>
                            <select className="flex h-12 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700 shadow-sm focus:outline-none focus:border-primary uppercase" value={form.frigorificoCostume} onChange={(e) => updateField("frigorificoCostume", e.target.value)}>
                              <option value="">Selecione...</option><option value="OUTROS">Outros</option><option value="JBS">JBS</option><option value="MINERVA">Minerva</option><option value="BEAUVALLET">Beauvallet</option><option value="MARFRIG">Marfrig</option><option value="PLENA">Plena</option><option value="MERCOFRIGO">Mercofrigo</option>
                            </select>
                          </div>
                          <FieldInput label="Abates (Cabeças no último ano)" type="number" placeholder="Ex: 500" value={form.cabecasAbatidasAno} onChange={(v) => updateField("cabecasAbatidasAno", v)} />
                        </div>
                        
                        <div className="space-y-2"><Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tipo de Venda</Label><div className="flex gap-2">{["DIRETO", "CONTRATO"].map((t) => (<button key={t} type="button" onClick={() => updateField("tipoVenda", t)} className={getToggleClass(form.tipoVenda, t)}>{t}</button>))}</div></div>
                        <div className="space-y-2"><Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tipo de Atividade</Label><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{["CRIA", "RECRIA", "ENGORDA", "CICLO COMPLETO"].map((t) => (<button key={t} type="button" onClick={() => updateField("tipoAtividade", t)} className={getToggleClass(form.tipoAtividade, t)}>{t}</button>))}</div></div>
                        <div className="space-y-2"><Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Terminação</Label><div className="grid grid-cols-3 gap-2">{["CONFINADO", "SEMI-CONF.", "PASTO"].map((t) => (<button key={t} type="button" onClick={() => updateField("tipoTerminacao", t)} className={getToggleClass(form.tipoTerminacao, t)}>{t}</button>))}</div></div>
                        <div className="space-y-2"><Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Habilitação</Label><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{["CHINA", "EUROPA", "MI", "OUTROS"].map((t) => (<button key={t} type="button" onClick={() => updateField("habilitacao", t)} className={getToggleClass(form.habilitacao, t)}>{t}</button>))}</div></div>
                      </CardContent>
                    </Card>

                    <Card className="border border-slate-200 shadow-sm bg-white rounded-xl">
                      <CardHeader className="bg-slate-50 border-b border-slate-100 py-3 px-5">
                        <CardTitle className="text-sm font-bold text-slate-700 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-primary" /> D. Rebanho e Fechamento
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-6 p-5">
                        <FieldInput label="Nº de Animais na Propriedade (Efetivo Total)" type="number" placeholder="Ex: 1500" value={form.numAnimais} onChange={(v) => updateField("numAnimais", v)} className="bg-blue-50/50 border-blue-200 focus:border-blue-500 font-black text-blue-900 text-lg" />
                        
                        <div className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200">
                          <Label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Previsão e Disponibilidade para Abate (Lotes)</Label>
                          
                          <div className="space-y-3">
                            {form.lotes.map((lote, index) => (
                              <div key={index} className="flex-1 grid grid-cols-1 sm:grid-cols-5 gap-2 w-full animate-in fade-in slide-in-from-left-2 items-center bg-white p-3 rounded-lg border border-slate-200 shadow-sm">
                                <div className="flex flex-col space-y-1">
                                  <Label className="text-[10px] text-slate-500 uppercase">Dias</Label>
                                  <Input type="number" placeholder="Ex: 45" className="h-10 text-xs font-bold bg-slate-50" value={lote.prazo_dias} onChange={(e) => {
                                    const newLotes = [...form.lotes];
                                    newLotes[index].prazo_dias = e.target.value;
                                    updateField('lotes', newLotes);
                                  }} />
                                </div>
                                <div className="flex flex-col space-y-1">
                                  <Label className="text-[10px] text-slate-500 uppercase">Qtd Cab</Label>
                                  <Input type="number" placeholder="Qtd" className="h-10 text-xs font-bold bg-slate-50" value={lote.quantidade_cabecas} onChange={(e) => {
                                    const newLotes = [...form.lotes];
                                    newLotes[index].quantidade_cabecas = e.target.value;
                                    updateField('lotes', newLotes);
                                  }} />
                                </div>
                                <div className="flex flex-col space-y-1">
                                  <Label className="text-[10px] text-slate-500 uppercase">Sexo</Label>
                                  <select className="h-10 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-bold uppercase" value={lote.sexo_animal} onChange={(e) => {
                                    const newLotes = [...form.lotes];
                                    newLotes[index].sexo_animal = e.target.value;
                                    updateField('lotes', newLotes);
                                  }}>
                                    <option value="BOI">BOI</option>
                                    <option value="VACA">VACA</option>
                                    <option value="AMBOS">MISTO</option>
                                  </select>
                                </div>
                                <div className="flex flex-col space-y-1">
                                  <Label className="text-[10px] text-slate-500 uppercase">Status</Label>
                                  <select className="h-10 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-bold uppercase" value={lote.status_lote} onChange={(e) => {
                                    const newLotes = [...form.lotes];
                                    newLotes[index].status_lote = e.target.value;
                                    updateField('lotes', newLotes);
                                  }}>
                                    <option value="DISPONIVEL">DISPONÍVEL</option>
                                    <option value="NEGOCIANDO">NEGOCIANDO</option>
                                    <option value="VENDIDO">VENDIDO</option>
                                  </select>
                                </div>
                                <div className="flex flex-col justify-end h-full">
                                  <Button variant="outline" size="sm" className="h-10 text-red-500 hover:bg-red-50 hover:text-red-600 border-red-200" onClick={() => {
                                    const newLotes = form.lotes.filter((_, i) => i !== index);
                                    updateField('lotes', newLotes);
                                  }}>
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                            
                            <Button 
                              variant="outline" 
                              className="w-full border-dashed border-2 border-slate-300 text-slate-500 hover:text-primary hover:border-primary hover:bg-primary/5 bg-slate-50 h-12" 
                              onClick={() => {
                                updateField('lotes', [...form.lotes, { prazo_dias: '', quantidade_cabecas: '', sexo_animal: 'BOI', status_lote: 'DISPONIVEL' }]);
                              }}
                            >
                              <Plus className="w-4 h-4 mr-2" /> ADICIONAR LOTE DE ABATE
                            </Button>
                          </div>

                        </div>
                      </CardContent>
                    </Card>

                    <div className="grid grid-cols-2 gap-4 pt-2">
                      <FieldInput label="Data" type="date" value={form.dataVisita} onChange={(v) => updateField("dataVisita", v)} />
                      <div className="space-y-1.5 opacity-70">
                        <Label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Visitante</Label>
                        <Input disabled value={form.visitante} className="h-12 bg-slate-100 font-bold uppercase" />
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Observações da Visita (Opcional)</Label>
                      <textarea 
                        className="w-full h-24 p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary uppercase transition-colors resize-none"
                        placeholder="Escreva detalhes da negociação, pendências ou características do lote..."
                        value={form.observacoes}
                        onChange={(e) => updateField("observacoes", e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Foto do Curral / Propriedade (Opcional)</Label>
                      
                      {form.imagem ? (
                         <div className="flex flex-col items-start gap-3">
                           <div className="border border-slate-200 bg-slate-50 rounded-xl p-2 w-full max-w-[200px] h-32 flex items-center justify-center overflow-hidden">
                             <img src={form.imagem} alt="Foto Capturada" className="w-full h-full object-cover rounded-lg" />
                           </div>
                           <Button variant="outline" size="sm" className="text-red-500 hover:bg-red-50 hover:text-red-600 border-red-200" onClick={clearCapturedPhoto}>
                             <Trash2 className="w-4 h-4 mr-2" /> Excluir Foto
                           </Button>
                         </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input 
                            type="file" 
                            accept="image/*" 
                            className="hidden" 
                            ref={fileInputImageRef} 
                            onChange={handleCaptureImagePhoto} 
                          />
                          <Button variant="outline" className="w-full sm:w-auto h-12 font-bold text-slate-600 border-slate-200 hover:bg-slate-50" onClick={() => {
                            if (fileInputImageRef.current) {
                               fileInputImageRef.current.setAttribute('capture', 'environment');
                               fileInputImageRef.current.click();
                            }
                          }}>
                            <Camera className="w-4 h-4 mr-2" /> TIRAR FOTO NA HORA
                          </Button>
                          <Button variant="outline" className="w-full sm:w-auto h-12 font-bold text-slate-600 border-slate-200 hover:bg-slate-50" onClick={() => {
                            if (fileInputImageRef.current) {
                               fileInputImageRef.current.removeAttribute('capture');
                               fileInputImageRef.current.click();
                            }
                          }}>
                            <ImageIcon className="w-4 h-4 mr-2" /> ESCOLHER DA GALERIA
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* 👇 BOTÃO DO CHECKLIST AGORA É OPCIONAL 👇 */}
                    <div className="my-8">
                      <Button
                        type="button"
                        onClick={() => setIsChecklistModalOpen(true)}
                        className={`w-full h-16 rounded-xl font-black text-sm uppercase shadow-lg transition-all ${
                          form.checklistFinalStatus 
                            ? "bg-emerald-600 hover:bg-emerald-700 text-white" 
                            : "bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300"
                        }`}
                      >
                        <ClipboardCheck className={`w-5 h-5 mr-2 ${form.checklistFinalStatus ? "text-white" : "text-slate-500"}`} />
                        {form.checklistFinalStatus ? `CHECKLIST PREENCHIDO: ${form.checklistFinalStatus}` : "PREENCHER CHECKLIST (OPCIONAL)"}
                      </Button>
                    </div>

                    <div className="border-t border-slate-200 pt-6 mt-6">
                      <Label className="text-xs font-bold text-slate-700 uppercase block mb-3 text-center tracking-widest">
                        Assinatura do Produtor / Recebedor
                      </Label>

                      <div className="flex flex-col items-center">
                        {form.produtorAssinatura ? (
                          <div className="flex flex-col items-center">
                            <div className="border border-slate-200 bg-white rounded-xl p-4 shadow-sm relative group overflow-hidden w-full max-w-[340px] flex justify-center">
                              <img src={form.produtorAssinatura} alt="Assinatura salva" className="max-h-32 w-auto object-contain mix-blend-multiply" />
                            </div>
                            <div className="flex gap-2 mt-4">
                              <Button variant="outline" size="sm" className="font-bold text-slate-600 border-slate-200 hover:bg-slate-100" onClick={apagarAssinaturaSalva}>
                                <Eraser className="w-4 h-4 mr-2" /> APAGAR E REFAZER
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center w-full">
                            <div className="relative border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-white transition-colors rounded-xl overflow-hidden shadow-sm" style={{ width: 340, height: 200 }}>
                              <Button 
                                type="button"
                                variant="ghost" 
                                size="icon" 
                                className="absolute top-2 right-2 z-20 text-slate-400 hover:text-primary bg-white/50 backdrop-blur-sm"
                                onClick={() => setIsSignatureFullscreen(true)}
                                title="Assinar em Tela Cheia"
                              >
                                <Maximize2 className="w-4 h-4" />
                              </Button>

                              <div className="absolute left-8 right-8 bottom-12 border-b-2 border-slate-300 border-dashed pointer-events-none opacity-50" />
                              
                              <SignatureCanvas 
                                ref={sigCanvas} 
                                penColor="black"
                                clearOnResize={false}
                                canvasProps={{ 
                                  width: 340, 
                                  height: 200,
                                  className: "absolute inset-0 cursor-crosshair touch-none z-10" 
                                }} 
                              />
                            </div>
                            
                            <div className="flex justify-between mt-3 w-[340px] gap-2">
                              <Button variant="outline" className="flex-1 text-slate-500 font-bold border-slate-200" onClick={limparAssinatura}>
                                <Eraser className="w-4 h-4 mr-2" /> Limpar
                              </Button>
                              
                              <input 
                                type="file" 
                                accept="image/*" 
                                className="hidden" 
                                ref={fileInputSignatureRef} 
                                onChange={handleCaptureSignaturePhoto} 
                              />
                              <Button variant="outline" className="flex-1 text-blue-600 font-bold border-blue-200 hover:bg-blue-50" onClick={() => {
                                if (fileInputSignatureRef.current) {
                                  fileInputSignatureRef.current.removeAttribute('capture');
                                  fileInputSignatureRef.current.click();
                                }
                              }}>
                                <ImageIcon className="w-4 h-4 mr-2" /> Galeria de Assin.
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <Button 
                      className="w-full h-16 text-lg font-black bg-slate-800 hover:bg-slate-900 text-white shadow-xl shadow-slate-800/20 rounded-xl tracking-wide transition-all active:scale-[0.98]" 
                      onClick={validateAndProceed} 
                      disabled={saving || !distance}
                    >
                      {saving ? <><Loader2 className="w-6 h-6 animate-spin mr-3" /> SINCRONIZANDO COM ERP...</> : !distance ? <><Loader2 className="w-6 h-6 animate-spin mr-3" /> CALCULANDO DISTÂNCIA...</> : "SALVAR VISITA E SINCRONIZAR"}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 👇 OCULTA O MAPA COMPLETO CASO SEJA FLUXO AVULSO EM FILA 👇 */}
          {step !== "idle" && !(step === "form" && isStandaloneAuditFlow) && (
            <div className="order-1 lg:order-2 h-[400px] lg:h-[calc(100vh-6rem)] lg:sticky lg:top-8 w-full rounded-2xl overflow-hidden border-4 border-white shadow-xl z-0 bg-slate-200">
              {typeof window !== "undefined" && (
                <MapContainer center={EMPRESA_COORDS} zoom={7} style={{ height: "100%", width: "100%", zIndex: 1 }}>
                  <RouteMapController
                    routePath={
                      routePath.length > 0
                        ? [...routePath, ...routeAccessPath.slice(1)]
                        : routeAccessPath
                    }
                  />
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />                
                  <CircleMarker center={EMPRESA_COORDS} radius={8} fillColor="#dc2626" color="#7f1d1d" weight={2} fillOpacity={1}>
                    <Tooltip direction="top" className="font-bold text-red-700" permanent={!userLocation}>Sede Beauvallet (Inhumas)</Tooltip>
                  </CircleMarker>
                  
                  {userLocation && (
                    <>
                      <CircleMarker center={userLocation} radius={8} fillColor={isRealLocation ? "#2563eb" : "#94a3b8"} color={isRealLocation ? "#1e3a8a" : "#475569"} weight={2} fillOpacity={1}>
                        <Tooltip direction="top" className={`font-bold ${isRealLocation ? 'text-blue-700' : 'text-slate-600'}`} permanent>{isRealLocation ? "Sua Posição GPS" : "Simulação (Goiânia)"}</Tooltip>
                      </CircleMarker>
                      {routePath.length > 0 && (
                        <Polyline positions={routePath} color={isRealLocation ? "#3b82f6" : "#94a3b8"} weight={5} opacity={0.8} />
                      )}
                      {routeAccessPath.length > 1 && (
                        <Polyline positions={routeAccessPath} color="#f59e0b" weight={5} dashArray="10, 10" opacity={0.95} />
                      )}
                    </>
                  )}
                </MapContainer>
              )}
                {!userLocation && (
                  <div className="hidden md:block absolute bottom-6 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-5 py-2.5 rounded-full shadow-lg border border-slate-200 z-[1000] pointer-events-none">
                    <p className="text-xs font-bold text-slate-700 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-red-600" /> Sede em Inhumas-GO. Inicie uma visita p/ traçar rota.
                    </p>
                  </div>
                )}
            </div>
          )}
          {step === "idle" && (
            <div className="order-1 lg:order-2 min-h-40 lg:min-h-64 w-full rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-slate-100 shadow-sm flex items-center justify-center p-6 text-center">
              <div className="max-w-sm">
                <div className="mx-auto mb-3 w-12 h-12 rounded-full bg-white shadow-sm border border-slate-200 flex items-center justify-center">
                  <MapPin className="w-6 h-6 text-primary" />
                </div>
                <p className="font-black text-slate-800">Mapa preparado para a visita</p>
                <p className="mt-1 text-sm text-slate-500">A rota e o mapa serão carregados somente ao iniciar uma visita, economizando memória do celular.</p>
              </div>
            </div>
          )}
        </div>
        
        {/* MODAL FULLSCREEN DE ASSINATURA */}
        {isSignatureFullscreen && (
          <div className="fixed inset-0 z-[99999] flex flex-col bg-slate-100 animate-in slide-in-from-bottom-full duration-300">
            <div className="bg-white px-4 py-4 flex items-center justify-between shadow-sm border-b border-slate-200 shrink-0">
              <div>
                <h2 className="text-lg font-black text-slate-800">Assinatura Digital</h2>
                <p className="text-xs font-bold text-slate-500 uppercase mt-0.5">Assine no espaço em branco</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => { setIsSignatureFullscreen(false); }} className="text-slate-400 hover:text-slate-700">
                <X className="w-6 h-6" />
              </Button>
            </div>

            <div ref={canvasWrapperRef} className="flex-1 bg-white relative overflow-hidden">
              <div className="absolute bottom-[20%] left-10 right-10 border-b-2 border-slate-200 border-dashed pointer-events-none opacity-50" />
              
              <SignatureCanvas 
                ref={sigCanvasFullscreen} 
                penColor="black"
                minWidth={4.0} 
                maxWidth={7.0} 
                dotSize={5.0}
                clearOnResize={false}
                canvasProps={{ 
                  width: Math.max(canvasSize.width, 300),
                  height: Math.max(canvasSize.height, 200),
                  className: "absolute inset-0 cursor-crosshair touch-none z-10" 
                }} 
              />
            </div>

            <div className="bg-white p-4 pb-8 shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.1)] shrink-0 flex gap-3 z-10 border-t border-slate-200">
              <Button variant="outline" className="flex-1 h-14 font-bold text-red-600 border-red-200 hover:bg-red-50 text-sm" onClick={limparAssinaturaModal}>
                <Eraser className="w-5 h-5 mr-2" /> LIMPAR
              </Button>
              <Button className="flex-1 h-14 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-lg shadow-emerald-600/20" onClick={salvarAssinaturaModal}>
                <Check className="w-5 h-5 mr-2" /> CONFIRMAR
              </Button>
            </div>
          </div>
        )}

        {/* MODAL DE BUSCA */}
        {isSearchModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <Card className="w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl border-none rounded-2xl overflow-hidden">
              <CardHeader className="border-b bg-slate-50 pb-4 shrink-0">
                <div className="flex justify-between items-center mb-4">
                  <CardTitle className="text-lg font-black flex items-center gap-2 text-slate-800">
                    <Search className="w-5 h-5 text-primary" /> Buscar Pecuarista no ERP
                  </CardTitle>
                  <button onClick={() => { setIsSearchModalOpen(false); setIsStandaloneAuditFlow(false); }} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-500">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input autoFocus placeholder="Filtrar por nome, município ou fazenda..." value={modalSearchTerm} onChange={(e) => setModalSearchTerm(e.target.value)} className="pl-10 h-12 text-sm font-bold text-slate-700 bg-white" />
                </div>
              </CardHeader>
              
              <CardContent className="overflow-y-auto p-0 bg-white">
                <Table>
                  <TableHeader className="bg-slate-50/80 sticky top-0 shadow-sm backdrop-blur-sm">
                    <TableRow>
                      <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500">Pecuarista</TableHead>
                      <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500">Local</TableHead>
                      <TableHead className="text-right font-bold text-[11px] uppercase tracking-wider text-slate-500 w-24">Ação</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoadingRanchers ? (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-12 text-slate-500 font-bold">
                          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                          Carregando pecuaristas quando necessário...
                        </TableCell>
                      </TableRow>
                    ) : filteredRanchers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} className="text-center py-10 text-slate-400 font-medium">Nenhum registro encontrado na base.</TableCell>
                      </TableRow>
                    ) : (
                      filteredRanchers.map((r, index) => {
                        const uniqueKey = `${r.COD_PRODUTOR}-${r.INSCRICAO || 'sn'}-${r.NOME_FAZENDA}-${r.MUNICIPIO}-${index}`;
                        return (
                          <TableRow key={uniqueKey} className="hover:bg-slate-50 cursor-pointer transition-colors" onClick={() => selectRancher(r)}>
                            <TableCell className="py-4">
                              <p className="font-black text-sm text-slate-800 uppercase">{r.NOME_PRODUTOR}</p>
                              <p className="text-[10px] font-bold text-slate-400 mt-0.5">CÓD: {r.COD_PRODUTOR} • IE: {r.INSCRICAO}</p>
                            </TableCell>
                            <TableCell className="py-4">
                              <p className="text-xs font-bold text-slate-700 uppercase">{r.NOME_FAZENDA}</p>
                              <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 mt-0.5"><MapPin className="w-3 h-3" /> {r.MUNICIPIO}</div>
                            </TableCell>
                            <TableCell className="text-right py-4 pr-4">
                             <Button size="sm" className="text-[10px] h-8 bg-slate-800 text-white hover:bg-slate-700 font-bold tracking-wider rounded-md">USAR DADOS</Button>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {/* MODAL DO CHECKLIST INTERNO DE AUDITORIA */}
        {isChecklistModalOpen && (
          <div className="fixed inset-0 z-[99999] flex flex-col bg-slate-50 animate-in slide-in-from-bottom-full duration-300">
            <div className="bg-white px-4 py-4 flex items-center justify-between shadow-sm border-b border-slate-200 shrink-0 sticky top-0 z-10">
              <div>
                <h2 className="text-lg font-black text-slate-800 flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-primary" /> Auditoria em Fazendas
                </h2>
                <p className="text-xs font-bold text-slate-500 uppercase mt-0.5">
                  {form.propriedade ? form.propriedade : 'Propriedade não informada'} • Aquisição de Matéria Prima
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setIsChecklistModalOpen(false)} className="text-slate-400 hover:text-slate-700 bg-slate-100 rounded-full">
                <X className="w-6 h-6" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar max-w-4xl mx-auto w-full">
              <div className="flex flex-wrap gap-4 mb-6 bg-white p-3 rounded-lg border border-slate-200 justify-center">
                <div className="flex items-center gap-2"><span className="w-6 h-6 rounded bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center text-xs border border-emerald-200">C</span> <span className="text-xs font-bold text-slate-600">Conforme</span></div>
                <div className="flex items-center gap-2"><span className="w-6 h-6 rounded bg-red-100 text-red-700 font-bold flex items-center justify-center text-xs border border-red-200">NC</span> <span className="text-xs font-bold text-slate-600">Não Conforme</span></div>
                <div className="flex items-center gap-2"><span className="w-6 h-6 rounded bg-slate-100 text-slate-500 font-bold flex items-center justify-center text-xs border border-slate-200">NA</span> <span className="text-xs font-bold text-slate-600">Não Aplicável</span></div>
              </div>

              <div className="space-y-8 pb-10">
                {Array.from(new Set(CHECKLIST_TEMPLATE.map(q => q.category))).map(category => (
                  <div key={category} className="space-y-3">
                    <h3 className="text-sm font-black text-slate-800 border-b border-slate-300 pb-2 uppercase tracking-widest">{category}</h3>
                    
                    {CHECKLIST_TEMPLATE.filter(q => q.category === category).map(q => {
                      const answer = form.checklist[q.id];
                      const obs = form.checklistObs[q.id] || "";
                      return (
                        <div key={q.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                          <div className="flex-1 pr-4">
                            <p className="text-sm font-bold text-slate-700 leading-snug">{q.text}</p>
                            <span className="text-[10px] font-bold text-slate-400 uppercase mt-1 inline-block bg-slate-100 px-2 py-0.5 rounded">Risco: {q.severity}</span>
                          </div>
                          
                          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                            <div className="flex bg-slate-100 p-1 rounded-lg gap-1 h-12">
                              <button 
                                type="button"
                                className={`w-12 sm:w-14 rounded-md font-black text-sm transition-all border ${answer === 'C' ? 'bg-emerald-500 text-white border-emerald-600 shadow-md scale-105' : 'bg-transparent text-slate-500 border-transparent hover:bg-slate-200'}`}
                                onClick={() => updateChecklistItem(q.id, 'C')}
                              >C</button>
                              <button 
                                type="button"
                                className={`w-12 sm:w-14 rounded-md font-black text-sm transition-all border ${answer === 'NC' ? 'bg-red-500 text-white border-red-600 shadow-md scale-105' : 'bg-transparent text-slate-500 border-transparent hover:bg-slate-200'}`}
                                onClick={() => updateChecklistItem(q.id, 'NC')}
                              >NC</button>
                              <button 
                                type="button"
                                className={`w-12 sm:w-14 rounded-md font-black text-sm transition-all border ${answer === 'NA' ? 'bg-slate-600 text-white border-slate-700 shadow-md scale-105' : 'bg-transparent text-slate-500 border-transparent hover:bg-slate-200'}`}
                                onClick={() => updateChecklistItem(q.id, 'NA')}
                              >NA</button>
                            </div>
                            <Input 
                              placeholder="Observação..." 
                              className="h-12 w-full sm:w-48 bg-slate-50 border-slate-200 text-xs font-bold text-slate-700 uppercase"
                              value={obs}
                              onChange={(e) => updateChecklistObs(q.id, e.target.value)}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ))}

                <div className="pt-6 border-t-2 border-slate-200 border-dashed">
                  <h3 className="text-sm font-black text-slate-800 mb-4 uppercase tracking-widest text-center">Conclusão da Auditoria</h3>
                  <div className="flex flex-col sm:flex-row gap-4 justify-center max-w-lg mx-auto">
                    <button 
                      type="button"
                      className={`flex-1 py-4 rounded-xl font-black text-lg transition-all border-2 flex items-center justify-center gap-2 ${form.checklistFinalStatus === 'APROVADA' ? 'bg-emerald-50 text-emerald-700 border-emerald-500 shadow-md' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50'}`}
                      onClick={() => updateField("checklistFinalStatus", "APROVADA")}
                    >
                      <CheckCircle2 className="w-6 h-6" /> FAZENDA APROVADA
                    </button>
                    <button 
                      type="button"
                      className={`flex-1 py-4 rounded-xl font-black text-lg transition-all border-2 flex items-center justify-center gap-2 ${form.checklistFinalStatus === 'REPROVADA' ? 'bg-red-50 text-red-700 border-red-500 shadow-md' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50'}`}
                      onClick={() => updateField("checklistFinalStatus", "REPROVADA")}
                    >
                      <X className="w-6 h-6" /> FAZENDA REPROVADA
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white p-4 shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.1)] shrink-0 z-10 border-t border-slate-200 flex justify-end">
               <Button className="h-14 bg-slate-800 hover:bg-slate-900 text-white font-black text-sm px-8 w-full sm:w-auto rounded-xl shadow-lg shadow-slate-800/20" onClick={() => setIsChecklistModalOpen(false)}>
                 SALVAR E VOLTAR PARA A VISITA
               </Button>
            </div>
          </div>
        )}

        {/* 👇 NOVO MODAL DE ALERTA PARA PULAR O CHECKLIST 👇 */}
        {confirmSkipChecklistModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <Card className="w-full max-w-md shadow-2xl overflow-hidden border-none rounded-2xl">
              <div className="h-2 w-full bg-blue-500" />
              <CardHeader className="text-center pt-8 pb-2">
                <div className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4 bg-blue-50 border border-blue-100 text-blue-500">
                  <ClipboardCheck className="w-8 h-8" />
                </div>
                <CardTitle className="text-2xl font-black text-slate-800">Checklist Não Preenchido</CardTitle>
              </CardHeader>
              <CardContent className="text-center pb-8 px-8">
                <p className="text-slate-500 font-medium leading-relaxed mb-8">
                  Você não preencheu a auditoria de Bem-Estar Animal. Deseja finalizar a visita mesmo assim e enviá-la sem o checklist?
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button 
                    variant="outline" 
                    className="flex-1 font-bold h-12 border-slate-200 text-slate-600 hover:bg-slate-50" 
                    onClick={() => {
                      setConfirmSkipChecklistModal(false);
                      setIsChecklistModalOpen(true);
                    }}
                  >
                    PREENCHER AGORA
                  </Button>
                  <Button 
                    className="flex-1 font-bold h-12 bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20" 
                    onClick={() => {
                      setConfirmSkipChecklistModal(false);
                      if (!isRealLocation) {
                        setConfirmSaveModal(true);
                      } else {
                        executeSavePayload();
                      }
                    }}
                  >
                    SIM, SALVAR SEM CHECKLIST
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* MODAL DE ALERTA DE GPS FALTANDO */}
        {confirmSaveModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <Card className="w-full max-w-md shadow-2xl overflow-hidden border-none rounded-2xl">
              <div className="h-2 w-full bg-amber-500" />
              <CardHeader className="text-center pt-8 pb-2">
                <div className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4 bg-amber-50 border border-amber-100 text-amber-500">
                  <MapPinOff className="w-8 h-8" />
                </div>
                <CardTitle className="text-2xl font-black text-slate-800">Atenção ao GPS!</CardTitle>
              </CardHeader>
              <CardContent className="text-center pb-8 px-8">
                <p className="text-slate-500 font-medium leading-relaxed mb-8">A localização real do seu dispositivo não foi coletada. Se você salvar agora, o relatório ficará registrado com a localização de simulação (Sede). Tem certeza que deseja continuar?</p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Button variant="outline" className="flex-1 font-bold h-12 border-slate-200 text-slate-600 hover:bg-slate-50" onClick={() => setConfirmSaveModal(false)}>VOLTAR</Button>
                  <Button className="flex-1 font-bold h-12 bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/20" onClick={() => executeSavePayload()}>SIM, GRAVAR ASSIM</Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* MODAL DE ALERTAS GERAIS E ERROS */}
        {alertModal && alertModal.isOpen && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <Card className="w-full max-w-md shadow-2xl overflow-hidden border-none rounded-2xl">
              <div className={`h-2 w-full ${alertModal.type === 'success' ? 'bg-emerald-500' : 'bg-red-500'}`} />
              <CardHeader className="text-center pt-8 pb-2">
                <div className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4 border ${alertModal.type === 'success' ? 'bg-emerald-50 border-emerald-100 text-emerald-500' : 'bg-red-50 border-red-100 text-red-500'}`}>
                  {alertModal.type === 'success' ? <CheckCircle2 className="w-8 h-8" /> : <AlertCircle className="w-8 h-8" />}
                </div>
                <CardTitle className="text-2xl font-black text-slate-800 tracking-tight">{alertModal.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-center pb-8 px-8">
                <p className="text-slate-500 font-medium leading-relaxed mb-8">{alertModal.message}</p>
                <Button 
                  className={`w-full h-14 text-base tracking-wide font-black shadow-lg ${alertModal.type === 'success' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-red-600 hover:bg-red-700 text-white'}`}
                  onClick={() => {
                    const action = alertModal.onCloseAction;
                    setAlertModal(null);
                    if (action) {
                      setTimeout(() => action(), 150);
                    }
                  }}
                >
                  OK, ENTENDIDO
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

      </div>
    </div>
  );
}

function FieldInput({ label, icon, className, value, onChange, ...props }: { label: string; icon?: React.ReactNode; value?: string; onChange?: (value: string) => void; } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</Label>
      <div className="relative">
        {icon && <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">{icon}</div>}
        <Input {...props} value={value} onChange={(e) => onChange?.(e.target.value)} className={`h-12 bg-slate-50 font-bold text-slate-700 border-slate-200 focus:bg-white focus:border-primary focus:ring-1 focus:ring-primary uppercase transition-colors ${icon ? "pl-10" : ""} ${className || ""}`} />
      </div>
    </div>
  );
}

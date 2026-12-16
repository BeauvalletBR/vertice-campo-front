import type { User } from "@/contexts/AuthContext";

export interface AccessRule {
  allowedSystems?: string[];
  allowedRoles?: string[];
  allowedModules?: string[];
  requireAllowedModule?: boolean;
  allowAdminBypass?: boolean;
  minNivel?: number;
}

const normalize = (value: unknown) => String(value || "").trim().toUpperCase();

export const APP_ROUTE_ACCESS = {
  usuarios: {
    allowedSystems: ["VERTICEMAIN"],
    allowedModules: ["USUARIOS"],
  },
  dashboard: {
    allowedSystems: ["VERTICECAMPO"],
    allowedModules: ["GERENCIAL"],
  },
  campo: {
    allowedSystems: ["VERTICECAMPO"],
    allowedModules: ["OPERACIONAL"],
  },
  visitas: {
    allowedSystems: ["VERTICECAMPO"],
    allowedModules: ["RELATORIOS"],
  },
  agendamento: {
    allowedSystems: ["VERTICECAMPO"],
    allowedRoles: ["ADMIN"],
    allowedModules: ["ADMIN"],
    minNivel: 3,
  },
  escala: {
    allowedSystems: ["VERTICECAMPO"],
    allowedRoles: ["ADMIN"],
    allowedModules: ["ESCALA", "ADMIN"],
  },
  contratos: {
    allowedSystems: ["VERTICEPCP"],
  },
  planejamentoSemanal: {
    allowedSystems: ["VERTICEPCP"],
    allowedModules: ["PLANEJAMENTO_SEMANAL"],
    requireAllowedModule: true,
    allowAdminBypass: true,
  },
  projecaoPecas: {
    allowedSystems: ["VERTICEPCP"],
    allowedModules: ["PROJ_PECAS"],
    requireAllowedModule: true,
  },
  pedidosMi: {
    allowedSystems: ["VERTICEMI"],
    allowedModules: ["PEDIDOS"],
    requireAllowedModule: true,
  },
  rendimento: {
    allowedSystems: ["VERTICECONTR"],
    allowedModules: ["RENDIMENTO"],
  },
  consultaCnpj: {
    allowedSystems: ["VERTICECONTR"],
    allowedModules: ["CONSULTA_CNPJ"],
    requireAllowedModule: true,
  },
  qualidade: {
    allowedSystems: ["VERTICEQUALI"],
    allowedModules: ["BLOQUEIO_PROD", "TIPOS_BLOQUEIO", "BLOQUEIO_QUAL", "DESBLOQUEIO_QUAL"],
    requireAllowedModule: true,
  },
  qualidadeTipos: {
    allowedSystems: ["VERTICEQUALI"],
    allowedModules: ["BLOQUEIO_PROD", "TIPOS_BLOQUEIO"],
    requireAllowedModule: true,
  },
  qualidadeBloqueio: {
    allowedSystems: ["VERTICEQUALI"],
    allowedModules: ["BLOQUEIO_PROD", "BLOQUEIO_QUAL"],
    requireAllowedModule: true,
  },
  qualidadeDesbloqueio: {
    allowedSystems: ["VERTICEQUALI"],
    allowedModules: ["BLOQUEIO_PROD", "DESBLOQUEIO_QUAL"],
    requireAllowedModule: true,
  },
} satisfies Record<string, AccessRule>;

const DESKTOP_DEFAULT_ROUTE_ORDER = [
  "/admin/usuarios",
  "/dashboard",
  "/campo",
  "/visitas",
  "/agendamento",
  "/escala",
  "/contratos",
  "/planejamento-semanal",
  "/projecao-pecas",
  "/pedidos-mi",
  "/rendimento/testes",
  "/consulta-cnpj",
  "/qualidade/bloqueio-qualidade",
] as const;

const MOBILE_DEFAULT_ROUTE_ORDER = [
  "/admin/usuarios",
  "/campo",
  "/dashboard",
  "/visitas",
  "/agendamento",
  "/escala",
  "/contratos",
  "/planejamento-semanal",
  "/projecao-pecas",
  "/pedidos-mi",
  "/rendimento/testes",
  "/consulta-cnpj",
  "/qualidade/bloqueio-qualidade",
] as const;

const ACCESS_BY_PATH: Record<string, AccessRule> = {
  "/admin/usuarios": APP_ROUTE_ACCESS.usuarios,
  "/dashboard": APP_ROUTE_ACCESS.dashboard,
  "/campo": APP_ROUTE_ACCESS.campo,
  "/campo/localizacao": APP_ROUTE_ACCESS.campo,
  "/visitas": APP_ROUTE_ACCESS.visitas,
  "/agendamento": APP_ROUTE_ACCESS.agendamento,
  "/escala": APP_ROUTE_ACCESS.escala,
  "/contratos": APP_ROUTE_ACCESS.contratos,
  "/planejamento-semanal": APP_ROUTE_ACCESS.planejamentoSemanal,
  "/planejamento-semanal/configuracao": APP_ROUTE_ACCESS.planejamentoSemanal,
  "/projecao-pecas": APP_ROUTE_ACCESS.projecaoPecas,
  "/projecao-pecas/projecao": APP_ROUTE_ACCESS.projecaoPecas,
  "/projecao-pecas/consulta": APP_ROUTE_ACCESS.projecaoPecas,
  "/projecao-pecas/configuracao": APP_ROUTE_ACCESS.projecaoPecas,
  "/pedidos-mi": APP_ROUTE_ACCESS.pedidosMi,
  "/rendimento/testes": APP_ROUTE_ACCESS.rendimento,
  "/consulta-cnpj": APP_ROUTE_ACCESS.consultaCnpj,
  "/qualidade/bloqueio-producao": APP_ROUTE_ACCESS.qualidade,
  "/qualidade/tipos-bloqueio": APP_ROUTE_ACCESS.qualidadeTipos,
  "/qualidade/bloqueio-qualidade": APP_ROUTE_ACCESS.qualidadeBloqueio,
  "/qualidade/desbloqueio-qualidade": APP_ROUTE_ACCESS.qualidadeDesbloqueio,
  "/qualidade/desbloqueio-producao": APP_ROUTE_ACCESS.qualidadeDesbloqueio,
};

const getUserSystems = (user: User): string[] => {
  const explicitSystems = (user.sistemas || []).map(normalize).filter(Boolean);
  const mappedSystems = Object.keys(user.modulosPorSistema || {})
    .map(normalize)
    .filter(Boolean);
  const systems = Array.from(new Set([...explicitSystems, ...mappedSystems]));

  // Sessões anteriores à separação por sistema só continham módulos do Campo.
  if (systems.length === 0 && (user.modulos || []).length > 0) {
    systems.push("VERTICECAMPO");
  }

  return systems;
};

const getUserModules = (user: User, systems: string[]): string[] => {
  const mappedModules = systems.flatMap((system) => {
    const entry = Object.entries(user.modulosPorSistema || {}).find(
      ([key]) => normalize(key) === system,
    );
    return (entry?.[1] || []).map(normalize);
  });

  if (mappedModules.length > 0) return Array.from(new Set(mappedModules));
  if (systems.includes("VERTICECAMPO")) return (user.modulos || []).map(normalize);
  return [];
};

export function hasAccessToRule(
  user: User | null | undefined,
  rule?: AccessRule,
): boolean {
  if (!rule) return true;
  if (!user) return false;

  const userRole = normalize(user.role);
  const isAdminRole = userRole === "ADMIN";
  const userSystems = getUserSystems(user);
  const allowedSystems = (rule.allowedSystems || []).map(normalize);

  if (
    allowedSystems.length > 0 &&
    !allowedSystems.some((system) => userSystems.includes(system)) &&
    !(rule.allowAdminBypass && isAdminRole)
  ) {
    return false;
  }

  const relevantSystems = allowedSystems.length > 0 ? allowedSystems : userSystems;
  const userModules = getUserModules(user, relevantSystems);
  const userNivel = Number(user.nivel || 0);
  const isAdmin = isAdminRole || userModules.includes("ADMIN");

  if (rule.requireAllowedModule) {
    const allowedModules = (rule.allowedModules || []).map(normalize);
    if (
      !allowedModules.some((module) => userModules.includes(module))
      && !(rule.allowAdminBypass && isAdmin)
    ) {
      return false;
    }
  }

  if (isAdmin) return true;

  const checks: boolean[] = [];

  if (rule.allowedRoles && rule.allowedRoles.length > 0) {
    checks.push(rule.allowedRoles.map(normalize).includes(userRole));
  }

  if (rule.allowedModules && rule.allowedModules.length > 0) {
    checks.push(
      rule.allowedModules
        .map(normalize)
        .some((module) => userModules.includes(module)),
    );
  }

  if (rule.minNivel !== undefined) {
    checks.push(userNivel >= rule.minNivel);
  }

  return checks.length === 0 || checks.some(Boolean);
}

export function getDefaultAuthorizedRoute(
  user: User | null | undefined,
  options?: { preferOperational?: boolean },
): string | null {
  if (!user) return null;

  const routeOrder = options?.preferOperational
    ? MOBILE_DEFAULT_ROUTE_ORDER
    : DESKTOP_DEFAULT_ROUTE_ORDER;

  return (
    routeOrder.find((path) => hasAccessToRule(user, ACCESS_BY_PATH[path])) || null
  );
}

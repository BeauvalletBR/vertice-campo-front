import { describe, expect, it } from "vitest";

import type { User } from "@/contexts/AuthContext";
import {
  canAccessAuthenticatedRoute,
  choosePostLoginRoute,
  normalizeAuthenticatedRoute,
} from "@/lib/auth-navigation";

const adminUser: User = {
  id: 1,
  name: "Administrador",
  login: "admin",
  role: "ADMIN",
  modulos: ["ADMIN"],
  nivel: 3,
};

const fieldUser: User = {
  id: 2,
  name: "Campo",
  login: "campo",
  role: "COMPRADOR",
  modulos: ["OPERACIONAL"],
  nivel: 1,
};

const contractsUser: User = {
  id: 3,
  name: "Contratos",
  login: "contratos",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICEPCP"],
  modulosPorSistema: {
    VERTICEPCP: ["CONTRATOS"],
  },
  nivel: 1,
};

const mainUser: User = {
  id: 4,
  name: "Gestor de acessos",
  login: "gestor",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICEMAIN"],
  modulosPorSistema: {
    VERTICEMAIN: ["USUARIOS"],
  },
  nivel: 1,
};

const rendimentoUser: User = {
  id: 5,
  name: "Rendimento",
  login: "rendimento",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICECONTR"],
  modulosPorSistema: {
    VERTICECONTR: ["RENDIMENTO"],
  },
  nivel: 1,
};

const pedidosMiUser: User = {
  id: 6,
  name: "Pedidos MI",
  login: "pedidos.mi",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICEMI"],
  modulosPorSistema: {
    VERTICEMI: ["PEDIDOS"],
  },
  nivel: 1,
};

const planejamentoSemanalUser: User = {
  id: 7,
  name: "Planejamento semanal",
  login: "planejamento.semanal",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICEPCP"],
  modulosPorSistema: {
    VERTICEPCP: ["PLANEJAMENTO_SEMANAL"],
  },
  nivel: 1,
};

const projecaoPecasUser: User = {
  id: 9,
  name: "Projeção de peças",
  login: "projecao.pecas",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICEPCP"],
  modulosPorSistema: {
    VERTICEPCP: ["PROJ_PECAS"],
  },
  nivel: 1,
};

const qualidadeUser: User = {
  id: 8,
  name: "Qualidade",
  login: "qualidade",
  role: "COMPRADOR",
  modulos: [],
  sistemas: ["VERTICEQUALI"],
  modulosPorSistema: {
    VERTICEQUALI: ["BLOQUEIO_PROD"],
  },
  nivel: 1,
};

describe("navegação após o login", () => {
  it("prioriza a rota originalmente solicitada e preserva seus parâmetros", () => {
    expect(
      choosePostLoginRoute(adminUser, {
        requestedRoute: "/escala?week=2026-W37#pedido-10",
        lastRoute: "/dashboard",
        isDesktop: true,
      }),
    ).toBe("/escala?week=2026-W37#pedido-10");
  });

  it("restaura a última tela autorizada no desktop", () => {
    expect(
      choosePostLoginRoute(adminUser, {
        lastRoute: "/escala/analise-mensal",
        isDesktop: true,
      }),
    ).toBe("/escala/analise-mensal");
  });

  it("abre a tela de escolha quando não existe destino anterior", () => {
    expect(
      choosePostLoginRoute(adminUser, {
        isDesktop: true,
      }),
    ).toBe("/inicio");
  });

  it("não restaura uma rota sem permissão para o usuário", () => {
    expect(
      choosePostLoginRoute(fieldUser, {
        requestedRoute: "/escala",
        lastRoute: "/dashboard",
        isDesktop: true,
      }),
    ).toBe("/inicio");
  });

  it("ignora a última tela do computador em uma tela móvel", () => {
    expect(
      choosePostLoginRoute(adminUser, {
        lastRoute: "/escala/dashboard",
        isDesktop: false,
      }),
    ).toBe("/inicio");
  });

  it("rejeita destinos externos e páginas desconhecidas", () => {
    expect(normalizeAuthenticatedRoute("https://example.com/escala")).toBeNull();
    expect(normalizeAuthenticatedRoute("//example.com/escala")).toBeNull();
    expect(normalizeAuthenticatedRoute("/pagina-inexistente")).toBeNull();
  });

  it("libera Contratos para quem possui algum módulo do VERTICEPCP", () => {
    expect(canAccessAuthenticatedRoute(contractsUser, "/contratos")).toBe(true);
    expect(
      choosePostLoginRoute(contractsUser, {
        requestedRoute: "/contratos",
        isDesktop: true,
      }),
    ).toBe("/contratos");
  });

  it("libera Projeção Peças somente pelo módulo específico", () => {
    expect(canAccessAuthenticatedRoute(projecaoPecasUser, "/projecao-pecas")).toBe(true);
    expect(canAccessAuthenticatedRoute(projecaoPecasUser, "/projecao-pecas/projecao")).toBe(true);
    expect(canAccessAuthenticatedRoute(projecaoPecasUser, "/projecao-pecas/consulta")).toBe(true);
    expect(canAccessAuthenticatedRoute(projecaoPecasUser, "/projecao-pecas/configuracao")).toBe(true);
    expect(canAccessAuthenticatedRoute(contractsUser, "/projecao-pecas")).toBe(false);
    expect(canAccessAuthenticatedRoute(planejamentoSemanalUser, "/projecao-pecas")).toBe(false);
    expect(canAccessAuthenticatedRoute(fieldUser, "/projecao-pecas")).toBe(false);
  });

  it("libera Planejamento semanal somente pelo módulo específico", () => {
    expect(canAccessAuthenticatedRoute(planejamentoSemanalUser, "/planejamento-semanal")).toBe(true);
    expect(canAccessAuthenticatedRoute(planejamentoSemanalUser, "/planejamento-semanal/configuracao")).toBe(true);
    expect(canAccessAuthenticatedRoute(contractsUser, "/planejamento-semanal")).toBe(false);
    expect(canAccessAuthenticatedRoute(fieldUser, "/planejamento-semanal")).toBe(false);
    expect(canAccessAuthenticatedRoute(adminUser, "/planejamento-semanal")).toBe(true);
  });

  it("não libera Campo ou Escala para usuário exclusivo do VERTICEPCP", () => {
    expect(canAccessAuthenticatedRoute(contractsUser, "/campo")).toBe(false);
    expect(canAccessAuthenticatedRoute(contractsUser, "/escala")).toBe(false);
  });

  it("libera o controle de usuários somente pelo VERTICEMAIN/USUARIOS", () => {
    expect(canAccessAuthenticatedRoute(mainUser, "/admin/usuarios")).toBe(true);
    expect(canAccessAuthenticatedRoute(contractsUser, "/admin/usuarios")).toBe(false);
    expect(canAccessAuthenticatedRoute(fieldUser, "/admin/usuarios")).toBe(false);
  });

  it("libera Teste de Rendimento somente pelo VERTICECONTR/RENDIMENTO", () => {
    expect(canAccessAuthenticatedRoute(rendimentoUser, "/rendimento/testes")).toBe(true);
    expect(
      canAccessAuthenticatedRoute(
        rendimentoUser,
        "/rendimento/cadastros/produtos",
      ),
    ).toBe(true);
    expect(canAccessAuthenticatedRoute(contractsUser, "/rendimento/testes")).toBe(false);
    expect(canAccessAuthenticatedRoute(fieldUser, "/rendimento/testes")).toBe(false);
  });

  it("libera Pedidos MI somente pelo VERTICEMI/PEDIDOS", () => {
    expect(canAccessAuthenticatedRoute(pedidosMiUser, "/pedidos-mi")).toBe(true);
    expect(canAccessAuthenticatedRoute(contractsUser, "/pedidos-mi")).toBe(false);
    expect(
      canAccessAuthenticatedRoute(
        { ...pedidosMiUser, modulosPorSistema: { VERTICEMI: ["OUTRO"] } },
        "/pedidos-mi",
      ),
    ).toBe(false);
  });

  it("libera Qualidade somente pelo VERTICEQUALI/BLOQUEIO_PROD", () => {
    expect(canAccessAuthenticatedRoute(qualidadeUser, "/qualidade/bloqueio-producao")).toBe(true);
    expect(canAccessAuthenticatedRoute(qualidadeUser, "/qualidade/desbloqueio-producao")).toBe(true);
    expect(canAccessAuthenticatedRoute(contractsUser, "/qualidade/bloqueio-producao")).toBe(false);
    expect(
      canAccessAuthenticatedRoute(
        {
          ...qualidadeUser,
          modulosPorSistema: { VERTICEQUALI: ["OUTRO_MODULO"] },
        },
        "/qualidade/bloqueio-producao",
      ),
    ).toBe(false);
    expect(canAccessAuthenticatedRoute(adminUser, "/qualidade/bloqueio-producao")).toBe(false);
  });
});

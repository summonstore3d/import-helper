import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Package,
  Boxes,
  Network,
  Factory,
  Truck,
  Receipt,
  Users,
  Landmark,
  Calculator,
  History,
  FileClock,
  Menu,
  X,
  KeyRound,
  Lock,
  ShieldCheck,
  FolderArchive,
  SlidersHorizontal,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AuthPanel } from "@/components/AuthPanel";
import { SaveStatus } from "@/components/SaveStatus";
import { NIVEIS, podeEditar, podeVer, ROTAS_LIVRES, useAcesso } from "@/lib/acesso";
import { useAuditor } from "@/state/auditor";

const nav = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/produtos", label: "Produtos", icon: Package },
  { to: "/insumos", label: "Matéria-prima e Insumos", icon: Boxes },
  { to: "/bom", label: "Estruturas / BOM", icon: Network },
  { to: "/centro-de-custos", label: "Custeio ABC", icon: Factory },
  { to: "/logistica", label: "Logística", icon: Truck },
  { to: "/despesas", label: "Despesas", icon: Receipt },
  { to: "/salarios", label: "Salários", icon: Users },
  { to: "/impostos", label: "Impostos", icon: Landmark },
  { to: "/premissas", label: "Premissas Precificação", icon: SlidersHorizontal },
  { to: "/precificacao", label: "Precificação", icon: Calculator },
  { to: "/historico", label: "Histórico", icon: History },
  { to: "/auditoria", label: "Logs e Controle", icon: FileClock },
  { to: "/auditor", label: "Auditor", icon: ShieldCheck },
  { to: "/fontes", label: "Bases/Fontes", icon: FolderArchive },
  { to: "/acessos", label: "Níveis de acesso", icon: KeyRound },
] as const;

export const ABAS = nav.map((n) => ({ to: n.to, label: n.label }));

export function AppShell({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const acesso = useAcesso();
  const statusAuditor = useAuditor().relatorio?.status;
  const visiveis = nav.filter((n) => podeVer(acesso.nivel, acesso.abas, n.to));
  const liberado = acesso.carregando || podeVer(acesso.nivel, acesso.abas, pathname);

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-64 shrink-0 flex-col bg-navy text-navy-foreground transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          aberto ? "flex translate-x-0" : "hidden lg:flex -translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-navy-foreground/15 bg-navy-deep px-4 py-4">
          <div>
            <p className="text-lg leading-none font-black tracking-tight">D&apos;AGOSTINI</p>
            <p className="mt-1 text-[10px] tracking-widest text-navy-muted uppercase">
              Indústria de Concreto
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar menu"
            className="text-navy-muted lg:hidden"
            onClick={() => setAberto(false)}
          >
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-3">
          <p className="px-3 pb-2 text-[10px] font-semibold tracking-widest text-navy-muted uppercase">
            Menu
          </p>
          <ul className="space-y-0.5">
            {visiveis.map((item) => {
              const ativo = pathname === item.to;
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={() => setAberto(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-sm px-3 py-2 text-sm font-medium transition-colors",
                      ativo
                        ? "border-l-2 border-green bg-navy-deep text-navy-foreground"
                        : "border-l-2 border-transparent text-navy-muted hover:bg-navy-deep/70 hover:text-navy-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.to === "/auditor" && statusAuditor ? (
                      <span
                        title={statusAuditor}
                        aria-label={`Status: ${statusAuditor}`}
                        className={cn(
                          "ml-auto size-2.5 shrink-0 rounded-full",
                          statusAuditor === "Aprovado" ? "bg-green" : statusAuditor === "Reprovado" ? "bg-destructive" : "bg-warn",
                        )}
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-navy-foreground/15 px-4 py-3 text-[11px] text-navy-muted">
          {acesso.nivel ? (
            <p className="mb-1 font-semibold text-navy-foreground">
              Nível: {NIVEIS.find((n) => n.id === acesso.nivel)?.nome}
            </p>
          ) : null}
          Base: Ferramenta de Precificação
          <br />
          atualizada em 28.08.2026
        </div>
      </aside>

      {aberto ? (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-30 bg-navy-deep/60 lg:hidden"
          onClick={() => setAberto(false)}
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 shadow-panel lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Abrir menu"
              className="text-foreground lg:hidden"
              onClick={() => setAberto(true)}
            >
              <Menu className="size-5" />
            </button>
            <div>
              <h2 className="text-base leading-tight font-bold tracking-tight text-foreground uppercase">
                Ferramenta de Precificação
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Sistema interno de gestão de custos e formação de preço
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SaveStatus />
            <AuthPanel compact />
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-6">
          {liberado ? (
            <>
              {acesso.logado && !acesso.carregando && !ROTAS_LIVRES.includes(pathname) && !podeEditar(acesso.nivel, acesso.editar, pathname) ? (
                <p role="status" className="mb-4 flex items-center gap-2 border-b border-border pb-3 text-sm text-muted-foreground"><Lock className="size-4 shrink-0" />Modo consulta — seu nível pode visualizar esta função, mas não salvar alterações.</p>
              ) : null}
              {children}
            </>
          ) : (
            <div className="mx-auto mt-16 max-w-md rounded-md border border-border bg-card p-6 text-center shadow-panel">
              <Lock className="mx-auto size-8 text-muted-foreground" />
              <h1 className="mt-3 text-lg font-bold text-foreground">
                {acesso.logado ? "Sem acesso a esta tela" : "Entre para continuar"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {acesso.logado
                  ? "Seu nível de acesso não inclui esta tela. Fale com o administrador."
                  : "Este sistema é de uso interno. Entre com sua conta para ver as telas liberadas para você."}
              </p>
              {acesso.logado ? (
                visiveis[0] ? (
                  <Link to={visiveis[0].to} className="mt-4 inline-block text-sm font-semibold text-primary underline">
                    Ir para {visiveis[0].label}
                  </Link>
                ) : null
              ) : (
                <Link to="/acesso" className="mt-4 inline-block rounded-sm bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
                  Entrar
                </Link>
              )}
            </div>
          )}
        </main>
        <footer className="border-t border-border px-4 py-3 text-[11px] text-muted-foreground lg:px-6">
          Sistema de precificação industrial com dados compartilhados, memória de cálculo e auditoria.
        </footer>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type Nivel = "admin" | "gerente" | "vendedor";

export const NIVEIS: { id: Nivel; nome: string }[] = [
  { id: "admin", nome: "Administrador" },
  { id: "gerente", nome: "Gerente" },
  { id: "vendedor", nome: "Vendedor" },
];

/** Telas sempre livres (login). */
export const ROTAS_LIVRES = ["/acesso"];

/** Admin sempre enxerga a tela de acessos, para não se trancar fora. */
export function podeVer(nivel: Nivel | null, abas: Set<string>, rota: string) {
  if (ROTAS_LIVRES.includes(rota)) return true;
  if (!nivel) return false;
  if (nivel === "admin" && rota === "/acessos") return true;
  return abas.has(rota);
}

/** Edição exige permissão explícita; admin nunca perde a configuração de acessos. */
export function podeEditar(nivel: Nivel | null, editar: Set<string>, rota: string) {
  if (!nivel || ROTAS_LIVRES.includes(rota)) return false;
  if (nivel === "admin" && rota === "/acessos") return true;
  return editar.has(rota);
}

/** Atualiza o par sem permitir edição de uma função invisível. */
export function proximaPermissao(visualizar: boolean, editar: boolean, tipo: "editar" | "visualizar", marcado: boolean) {
  return tipo === "editar"
    ? { visualizar: marcado || visualizar, editar: marcado }
    : { visualizar: marcado, editar: marcado && editar };
}

export function useEdicao(rota: string) {
  const acesso = useAcesso();
  return !acesso.carregando && podeEditar(acesso.nivel, acesso.editar, rota);
}

export function useAcesso() {
  const [estado, setEstado] = useState<{
    carregando: boolean;
    logado: boolean;
    nivel: Nivel | null;
    abas: Set<string>;
    editar: Set<string>;
  }>({ carregando: true, logado: false, nivel: null, abas: new Set(), editar: new Set() });

  const carregar = useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      setEstado({ carregando: false, logado: false, nivel: null, abas: new Set(), editar: new Set() });
      return;
    }
    const { data: nivel } = await supabase.rpc("ensure_my_role");
    const { data: perms } = await supabase
      .from("role_permissions")
      .select("tab,can_edit")
      .eq("role", (nivel ?? "vendedor") as Nivel);
    setEstado({
      carregando: false,
      logado: true,
      nivel: (nivel as Nivel) ?? null,
      abas: new Set((perms ?? []).map((p) => p.tab)),
      editar: new Set((perms ?? []).filter((p) => p.can_edit).map((p) => p.tab)),
    });
  }, []);

  useEffect(() => {
    void carregar();
    const { data } = supabase.auth.onAuthStateChange((e) => {
      if (e === "SIGNED_IN" || e === "SIGNED_OUT" || e === "USER_UPDATED") void carregar();
    });
    const recarregar = () => void carregar();
    window.addEventListener("acessos-alterados", recarregar);
    window.addEventListener("focus", recarregar);
    const intervalo = window.setInterval(recarregar, 15000);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("acessos-alterados", recarregar);
      window.removeEventListener("focus", recarregar);
      window.clearInterval(intervalo);
    };
  }, [carregar]);

  return estado;
}

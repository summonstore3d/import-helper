ALTER TABLE public.role_permissions ADD COLUMN can_edit boolean NOT NULL DEFAULT false;
UPDATE public.role_permissions SET can_edit = role IN ('admin','gerente');
GRANT UPDATE ON public.role_permissions TO authenticated;
CREATE POLICY "Admins edit permissions" ON public.role_permissions FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

CREATE FUNCTION public.can_edit_tab(_tab text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id=auth.uid() AND ((_tab='/acessos' AND u.role='admin') OR EXISTS (SELECT 1 FROM public.role_permissions p WHERE p.role=u.role AND p.tab=_tab AND p.can_edit)))
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_tab(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_tab(text) TO authenticated, service_role;

CREATE FUNCTION public.set_role_permission(_role public.app_role, _tab text, _view boolean, _edit boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only administrators configure permissions'; END IF;
 IF _role='admin' AND _tab='/acessos' THEN
  INSERT INTO public.role_permissions(role,tab,can_edit) VALUES(_role,_tab,true) ON CONFLICT(role,tab) DO UPDATE SET can_edit=true;
 ELSIF _view OR _edit THEN
  INSERT INTO public.role_permissions(role,tab,can_edit) VALUES(_role,_tab,_edit) ON CONFLICT(role,tab) DO UPDATE SET can_edit=EXCLUDED.can_edit;
 ELSE
  DELETE FROM public.role_permissions WHERE role=_role AND tab=_tab;
 END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_role_permission(public.app_role,text,boolean,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_role_permission(public.app_role,text,boolean,boolean) TO authenticated, service_role;

CREATE FUNCTION public.protect_admin_access() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' AND OLD.role='admin' AND OLD.tab='/acessos' THEN RAISE EXCEPTION 'Administrator access cannot be removed'; END IF;
 IF TG_OP='UPDATE' AND OLD.role='admin' AND OLD.tab='/acessos' AND (NEW.role<>'admin' OR NEW.tab<>'/acessos' OR NOT NEW.can_edit) THEN RAISE EXCEPTION 'Administrator access cannot be removed'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_admin_access BEFORE UPDATE OR DELETE ON public.role_permissions FOR EACH ROW EXECUTE FUNCTION public.protect_admin_access();

CREATE FUNCTION public.guard_function_edit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE d text; tab text; allowed boolean; oldtab text;
BEGIN
 IF auth.uid() IS NULL THEN
  IF current_user IN ('authenticated','anon') THEN RAISE EXCEPTION 'Sign in to edit'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='system_state' THEN
  d := CASE WHEN TG_OP='DELETE' THEN OLD.domain ELSE NEW.domain END;
  tab := CASE
   WHEN d IN ('expenses','expensesSheet') THEN '/despesas'
   WHEN d='settings' THEN '/precificacao'
   WHEN d='materials' THEN '/insumos'
   WHEN d='bom' THEN '/bom'
   WHEN d='costCenters' THEN '/centro-de-custos'
   WHEN d='logistics' THEN '/logistica'
   WHEN d='salaries' THEN '/salarios'
   WHEN d='taxes' THEN '/impostos'
   WHEN d='assumptions' THEN '/premissas'
   WHEN d IN ('products','saleTypes','periclesPrices') THEN '/produtos'
   WHEN d LIKE 'margin:%' OR d LIKE 'discount:%' THEN '/precificacao'
   WHEN d LIKE 'auditor:%' THEN '/auditor'
   ELSE NULL END;
  allowed := tab IS NOT NULL AND public.can_edit_tab(tab);
  IF d <> 'assumptions' AND d NOT LIKE 'auditor:%' THEN allowed := allowed OR public.can_edit_tab('/fontes'); END IF;
  IF d LIKE 'margin:%' OR d LIKE 'discount:%' THEN allowed := allowed OR public.can_edit_tab('/premissas'); END IF;
  IF TG_OP='UPDATE' AND NEW.domain<>OLD.domain THEN RAISE EXCEPTION 'State domain cannot be changed'; END IF;
 ELSIF TG_TABLE_NAME='price_simulations' THEN
  allowed := public.can_edit_tab('/precificacao');
 ELSIF TG_TABLE_NAME='fontes_arquivos' THEN
  allowed := public.can_edit_tab('/fontes');
 ELSE
  allowed := false;
 END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'This function is read-only for your role'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_function_edit BEFORE INSERT OR UPDATE OR DELETE ON public.system_state FOR EACH ROW EXECUTE FUNCTION public.guard_function_edit();
CREATE TRIGGER guard_function_edit BEFORE INSERT OR UPDATE OR DELETE ON public.price_simulations FOR EACH ROW EXECUTE FUNCTION public.guard_function_edit();
CREATE TRIGGER guard_function_edit BEFORE INSERT OR UPDATE OR DELETE ON public.fontes_arquivos FOR EACH ROW EXECUTE FUNCTION public.guard_function_edit();
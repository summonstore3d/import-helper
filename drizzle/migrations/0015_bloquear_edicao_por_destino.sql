CREATE OR REPLACE FUNCTION public.guard_function_edit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE d text; tab text; allowed boolean;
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
  IF TG_OP='UPDATE' AND NEW.domain<>OLD.domain THEN RAISE EXCEPTION 'State domain cannot be changed'; END IF;
 ELSIF TG_TABLE_NAME='price_simulations' THEN allowed := public.can_edit_tab('/precificacao');
 ELSIF TG_TABLE_NAME='fontes_arquivos' THEN allowed := public.can_edit_tab('/fontes');
 ELSE allowed := false;
 END IF;
 IF NOT allowed THEN RAISE EXCEPTION 'This function is read-only for your role'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE POLICY "Source file editing permission insert" ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (bucket_id <> 'bases-fontes' OR (select public.can_edit_tab('/fontes')));
CREATE POLICY "Source file editing permission update" ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING (bucket_id <> 'bases-fontes' OR (select public.can_edit_tab('/fontes'))) WITH CHECK (bucket_id <> 'bases-fontes' OR (select public.can_edit_tab('/fontes')));
CREATE POLICY "Source file editing permission delete" ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING (bucket_id <> 'bases-fontes' OR (select public.can_edit_tab('/fontes')));
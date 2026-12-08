ALTER TABLE public.fontes_arquivos
  ADD COLUMN propagado_em timestamptz,
  ADD COLUMN propagacao_resumo text;

GRANT UPDATE (propagado_em, propagacao_resumo) ON public.fontes_arquivos TO authenticated;

CREATE POLICY "Managers mark source propagation" ON public.fontes_arquivos FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente'));

CREATE OR REPLACE FUNCTION public.validate_base_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF (TG_OP <> 'INSERT' AND OLD.domain IN ('logistics','salaries','taxes'))
     OR (TG_OP <> 'DELETE' AND NEW.domain IN ('logistics','salaries','taxes')) THEN
    IF auth.uid() IS NOT NULL AND NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente')) THEN
      RAISE EXCEPTION 'Only managers and administrators can change source bases';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_base_state
BEFORE INSERT OR UPDATE OR DELETE ON public.system_state
FOR EACH ROW EXECUTE FUNCTION public.validate_base_state();
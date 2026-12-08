CREATE OR REPLACE FUNCTION public.validate_auditor_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF (TG_OP <> 'INSERT' AND OLD.domain LIKE 'auditor:%') OR (TG_OP <> 'DELETE' AND NEW.domain LIKE 'auditor:%') THEN
    IF auth.uid() IS NOT NULL AND NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente')) THEN
      RAISE EXCEPTION 'Only managers and administrators can change auditor settings';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_auditor_state
BEFORE INSERT OR UPDATE OR DELETE ON public.system_state
FOR EACH ROW EXECUTE FUNCTION public.validate_auditor_state();
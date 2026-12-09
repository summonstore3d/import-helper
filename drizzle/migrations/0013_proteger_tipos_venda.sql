CREATE OR REPLACE FUNCTION public.validate_base_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (TG_OP <> 'INSERT' AND OLD.domain IN ('logistics','salaries','taxes','products','assumptions','saleTypes'))
     OR (TG_OP <> 'DELETE' AND NEW.domain IN ('logistics','salaries','taxes','products','assumptions','saleTypes')) THEN
    IF auth.uid() IS NOT NULL AND NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'gerente')) THEN
      RAISE EXCEPTION 'Only managers and administrators can change source bases';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;
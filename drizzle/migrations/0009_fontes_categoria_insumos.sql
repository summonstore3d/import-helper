ALTER TABLE public.fontes_arquivos DROP CONSTRAINT IF EXISTS fontes_arquivos_categoria_check;
ALTER TABLE public.fontes_arquivos ADD CONSTRAINT fontes_arquivos_categoria_check
  CHECK (categoria IN ('produtos','estruturas','insumos','despesas','logistica','salarios','impostos'));
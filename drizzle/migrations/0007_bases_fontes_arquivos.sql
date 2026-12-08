CREATE TABLE public.fontes_arquivos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria text NOT NULL CHECK (categoria IN ('produtos','estruturas','despesas','logistica','salarios','impostos')),
  nome_arquivo text NOT NULL,
  caminho text NOT NULL UNIQUE,
  tamanho bigint NOT NULL DEFAULT 0,
  tipo text,
  observacao text,
  enviado_por uuid NOT NULL DEFAULT auth.uid(),
  enviado_por_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fontes_arquivos_categoria_idx ON public.fontes_arquivos (categoria, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.fontes_arquivos TO authenticated;
GRANT ALL ON public.fontes_arquivos TO service_role;
ALTER TABLE public.fontes_arquivos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers read source files" ON public.fontes_arquivos FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente'));
CREATE POLICY "Managers add source files" ON public.fontes_arquivos FOR INSERT TO authenticated
  WITH CHECK ((public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente')) AND enviado_por = auth.uid());
CREATE POLICY "Admins delete source files" ON public.fontes_arquivos FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "Managers read bases-fontes objects" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'bases-fontes' AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente')));
CREATE POLICY "Managers upload bases-fontes objects" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bases-fontes' AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'gerente')));
CREATE POLICY "Admins delete bases-fontes objects" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bases-fontes' AND public.has_role(auth.uid(),'admin'));

INSERT INTO public.role_permissions (role, tab) VALUES ('admin','/fontes'), ('gerente','/fontes')
ON CONFLICT DO NOTHING;
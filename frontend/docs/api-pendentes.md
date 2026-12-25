# Endpoints pendentes no backend (gmoney)

Existentes (backend/core/urls.py):
- /api/segments/ (GET)
- /api/categories/ (GET, ?parent=slug|root) e /api/categories/<slug>/ (CRUD)
- /api/products/ (GET, ?segmento=&categoria=&q=&incluir_inativos=1) e /api/products/<id>/ (CRUD)
- /api/stores/ (GET) e /api/stores/<slug>/ (CRUD)
- /api/attributes/ (GET, ?categoria=slug)
- /api/auth/login/ (POST {username, password} → {key}), /api/auth/logout/, /api/auth/user/
- /api/home/ (GET)

Pendentes (necessários para Presentes, Artigos e alguns filtros):

1) GET /api/gifts/ e CRUD /api/gifts/<id>/
Modelo GiftCarouselItem já existe em products/models.py. Criar serializer + ViewSet + rota:
   serializer: id, titulo, subtitulo, imagem (URL ou nome do arquivo), link, botao, position, is_active
   (hoje o modelo aponta para Product via OneToOne e guarda title/subtitle/image/badge;
    adicionar campos link/botao ou derivar do AffiliateLink principal do produto).
   ViewSet: queryset GiftCarouselItem.objects.filter(is_active=True).order_by("position","id")
   ler arquivo no router: router.register("gifts", GiftViewSet, basename="gifts")

2) GET /api/articles/ e /api/articles/<slug>/
Novo app "blog" com modelo Article:
   titulo, slug, resumo, capa (ImageField), autor, data, conteudo (JSONField com blocos
   [{tipo: "paragrafo"|"secao"|"figura"|"link", texto, url}])
   ViewSet público (leitura) + escrita restrita por DjangoModelPermissions.
   router.register("articles", ArticleViewSet, basename="articles"), lookup_field = "slug"

3) Filtro ?loja=<slug> em ProductViewSet
   loja = self.request.query_params.get("loja")
   if loja: qs = qs.filter(affiliate_links__store__slug=loja, affiliate_links__is_active=True).distinct()
   (enquanto não existir, o frontend filtra pelo campo links[].loja_slug)

4) Expor categoria_slug no ProductSerializer de leitura
   get_categoria_slug(self, obj): return obj.category.slug if obj.category_id else ""
   (o frontend resolve por nome hoje, mas o slug evita ambiguidade)

5) Expor/criar logo em StoreSerializer
   incluir "logo" nos fields e aceitar upload multipart em /api/stores/
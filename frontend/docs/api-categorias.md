# Categorias hierárquicas — mudanças necessárias no backend (gmoney)

## Situação atual
- `products.models.Category` já tem `parent` (FK para si), `position`, `is_active`, `icon`, `image`.
  A árvore cabe no banco sem nova tabela.
- `CategorySerializer` devolve: slug, nome, parent (slug), icon, description, imagem, position, is_active.
- `CategoryViewSet`: filtro `?parent=slug` ou `?parent=root`.
- Nada impede hoje uma categoria com filhos receber produtos, nem impede um produto
  ser vinculado a uma categoria de grupo.

## 1. Modelo — campo `kind`

class Category(TimeStampedModel):
    class Kind(models.TextChoices):
        GROUP = "grupo", "Grupo"
        PRODUCT = "produto", "Produto"

    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.GROUP)

### Regras em `clean()`

1. `parent_id == pk` → erro "A categoria não pode ser pai de si mesma."
2. `parent.kind == PRODUCT` → erro "Categoria de produto é folha e não aceita subcategorias."
3. Ciclo: subir pelos `parent` do pai; se encontrar `self.pk` → erro de hierarquia circular.
4. `kind == PRODUCT` e existem `children` → erro "Categoria com subcategorias precisa ser do tipo grupo."
5. Produto só pode ser vinculado a categoria com `kind == PRODUCT` (validação no
   `ProductWriteSerializer.validate`, não no Category).

### Migração de dados

Iterar as categorias existentes:
    para cada c em Category.objects.all():
        c.kind = "grupo" if c.children.exists() else "produto"
        c.save(update_fields=["kind"])
Depois tornar `kind` obrigatório (remover default ou manter default GROUP para novos registros).

## 2. Leitura — campos extras no CategorySerializer

- `kind` (grupo|produto)
- `is_leaf` (serializer method: `not obj.children.exists()`)
- `caminho` (lista de slugs dos ancestrais até a raiz, inclusive o próprio)
- `children_count` e `products_count` (annotations no queryset para o painel não fazer N consultas)

O `SegmentSerializer` continua sendo só os nós raiz (`parent__isnull=True`).

## 3. Escrita — CategoryWriteSerializer

- aceitar `kind` no payload;
- manter `parent` como SlugRelatedField;
- rodar `instance.full_clean()` antes de salvar para aplicar as regras acima
  (mesmo padrão de `clean_or_raise` usado em Store).

## 4. ViewSet

- filtro novo `?kind=grupo|produto`;
- `?parent=root` já existe; aceitar `?parent=<slug>` em qualquer nível (já aceita);
- para editores (`change_category`), expor também categorias inativas com `?incluir_inativas=1`
  (hoje o filtro é: quem não tem permissão só enxerga `is_active=True`).

## 5. Endpoint público de árvore (para o menu estilo Mercado Livre)

GET /api/categories/tree/
Resposta aninhada, só ativas:

[
  {
    "slug": "eletrodomesticos",
    "nome": "Eletrodomésticos",
    "icon": "refrigerator",
    "filhos": [
      { "slug": "cozinha", "nome": "Cozinha", "filhos": [
          { "slug": "geladeiras", "nome": "Geladeiras", "filhos": [] }
      ]}
    ]
  }
]

Implementar com um serializer recursivo (SerializerMethodField sobre `children`) e
queryset `Category.objects.filter(is_active=True, parent__isnull=True).prefetch_related("children")`.

## 6. Proteção na exclusão

`Category.parent` é PROTECT e `Product.category` é PROTECT: excluir grupo com filhos
ou categoria com produtos devolve 500 hoje. Tratar no ViewSet e devolver 400 com a
mensagem "Existem subcategorias/produtos vinculados".
#!/usr/bin/env python3
"""Aplica o mecanismo de unidades nos arquivos já existentes do gmoney.

Uso, na raiz do repositório (a pasta que contém backend/ e frontend/):

    python apply_units_patch.py

Cada substituição é verificada por âncora. Se alguma âncora não casar, o
script para ANTES de gravar e diz qual trecho falhou. Os arquivos alterados
recebem backup .bak.
"""

from __future__ import annotations

import re
import shutil
import sys
from pathlib import Path

ROOT = Path.cwd()
MODELS = ROOT / "backend/products/models.py"
SERIALIZERS = ROOT / "backend/products/serializers.py"
STORE = ROOT / "frontend/src/lib/store.js"
SECTION = ROOT / "frontend/src/pages/painel/ProductsSection.jsx"
MIGRATIONS = ROOT / "backend/products/migrations"

DOTALL = re.DOTALL


class PatchError(RuntimeError):
    pass


def _read(path: Path) -> str:
    if not path.exists():
        raise PatchError(f"arquivo não encontrado: {path}")
    return path.read_text(encoding="utf-8")


def _write(path: Path, text: str) -> None:
    backup = path.with_name(path.name + ".bak")
    if not backup.exists():
        shutil.copy2(path, backup)
    path.write_text(text, encoding="utf-8")


def _apply(text: str, pattern: str, replacement, label: str, flags: int = 0) -> str:
    """Substitui uma única ocorrência; falha se a âncora não casar."""
    new_text, count = re.subn(pattern, lambda _m: replacement, text, count=1, flags=flags)
    if count != 1:
        raise PatchError(label)
    return new_text


# --------------------------------------------------------------------------- #
# 1. backend/products/models.py — campo ProductSpecification.unit
# --------------------------------------------------------------------------- #
UNIT_FIELD = '''    unit = models.CharField(
        max_length=20,
        blank=True,
        help_text=(
            "Unidade escolhida no seletor (cm, L, kg, °C, BRL...). "
            "Vazio = usa a unidade do atributo do catálogo."
        ),
    )
'''


def patch_models() -> str:
    text = _read(MODELS)
    pattern = (
        r"(    value_text = models\.CharField\(max_length=255, blank=True\)\n"
        r"    value_number = models\.DecimalField\(max_digits=10, decimal_places=3, null=True, blank=True\)\n)"
        r"(    position = models\.PositiveSmallIntegerField\(default=0\))"
    )
    new_text, count = re.subn(
        pattern,
        lambda m: m.group(1) + UNIT_FIELD + m.group(2),
        text,
        count=1,
    )
    if count != 1:
        raise PatchError(
            "models.py: não encontrei o bloco value_text/value_number/position "
            "de ProductSpecification."
        )
    _write(MODELS, new_text)
    return "models.py: campo ProductSpecification.unit adicionado"


# --------------------------------------------------------------------------- #
# 2. backend/products/serializers.py — get_specs + SpecificationWriteSerializer
# --------------------------------------------------------------------------- #
GET_SPECS = '''    def get_specs(self, obj):
        """Características em Chave/Valor já convertidas para o país da requisição.

        O país vem do mesmo critério do resto da API (X-Market, cookie ou
        ?market=). `valor` sai convertido e formatado; `valor_original` é o
        número digitado; `unidade` é o código escolhido no seletor.
        """
        from localization.services import resolve_region
        from products.specs import spec_payload

        request = self.context.get("request")
        region = resolve_region(request) if request is not None else ""
        return [spec_payload(spec, region) for spec in obj.specifications.all()]

'''

SPEC_WRITE = '''class SpecificationWriteSerializer(serializers.ModelSerializer):
    """Característica do produto.

    `value_text` recebe SOMENTE número (ou "55 x 70 x 180" para dimensões).
    `unit` é o código vindo do combobox; vazio = usa a unidade do atributo.
    Valor que não é número é recusado com erro em `value_text`.
    """

    attribute = serializers.PrimaryKeyRelatedField(
        queryset=SpecificationAttribute.objects.all(),
        required=False,
        allow_null=True,
    )
    key = serializers.CharField(required=False, allow_blank=True, max_length=120)
    unit = serializers.CharField(
        required=False, allow_blank=True, allow_null=True, max_length=20
    )

    class Meta:
        model = ProductSpecification
        fields = ("attribute", "key", "value_text", "value_number", "unit", "position")
        extra_kwargs = {
            "value_text": {"required": False, "allow_blank": True},
            "value_number": {"required": False, "allow_null": True},
            "position": {"required": False},
        }

    def validate(self, attrs):
        from decimal import Decimal

        from localization.units import SpecValueError, normalize_unit, parse_values

        attribute = attrs.get("attribute", getattr(self.instance, "attribute", None))
        key = (attrs.get("key") or "").strip()

        if attribute is not None:
            attrs["key"] = attribute.name
        elif key:
            attrs["key"] = key
        else:
            raise serializers.ValidationError(
                {"key": "Informe o nome da característica."}
            )

        raw_unit = attrs.get("unit", getattr(self.instance, "unit", ""))
        raw_unit = (raw_unit or "").strip()
        if raw_unit:
            code = normalize_unit(raw_unit)
            if code is None:
                raise serializers.ValidationError(
                    {"unit": f'Unidade desconhecida: "{raw_unit}".'}
                )
            attrs["unit"] = code
        else:
            attrs["unit"] = ""

        effective = attrs["unit"] or (
            (normalize_unit(attribute.unit) or "") if attribute is not None else ""
        )
        value_text = attrs.get("value_text", getattr(self.instance, "value_text", ""))
        value_text = (value_text or "").strip()

        if effective and value_text:
            try:
                numbers = parse_values(value_text)
            except SpecValueError as exc:
                raise serializers.ValidationError({"value_text": str(exc)})
            attrs["value_number"] = (
                Decimal(str(numbers[0])).quantize(Decimal("0.001"))
                if len(numbers) == 1
                else None
            )

        return attrs

'''


def patch_serializers() -> str:
    text = _read(SERIALIZERS)

    text = _apply(
        text,
        r"    def get_specs\(self, obj\):.*?\n(?=    def |    @|class |\Z)",
        GET_SPECS,
        "serializers.py: método ProductSerializer.get_specs",
        DOTALL,
    )
    text = _apply(
        text,
        r"class SpecificationWriteSerializer\(serializers\.ModelSerializer\):.*?\n(?=class |\Z)",
        SPEC_WRITE,
        "serializers.py: classe SpecificationWriteSerializer",
        DOTALL,
    )

    _write(SERIALIZERS, text)
    return "serializers.py: get_specs convertido + SpecificationWriteSerializer com unit"


# --------------------------------------------------------------------------- #
# 3. frontend/src/lib/store.js — envia `unit` no payload
# --------------------------------------------------------------------------- #
def patch_store() -> str:
    text = _read(STORE)
    pattern = (
        r"(          attribute: s\.attribute \|\| null,\n"
        r"          key: String\(s\.chave\)\.trim\(\),\n)"
        r"(          value_text: text,\n)"
    )
    replacement = (
        "          attribute: s.attribute || null,\n"
        "          key: String(s.chave).trim(),\n"
        "          unit: s.unidade || '',\n"
        "          value_text: text,\n"
    )
    text = _apply(text, pattern, replacement, "store.js: item de specifications em productToPayload")
    _write(STORE, text)
    return "store.js: productToPayload envia unit"


# --------------------------------------------------------------------------- #
# 4. frontend/src/pages/painel/ProductsSection.jsx
# --------------------------------------------------------------------------- #
IMPORTS = """import { PromptDialog } from './dialogs';
import useUnitCatalog from '../../lib/useUnitCatalog';
import SpecValueField from '../../components/SpecValueField';
"""

INITIAL_ROW = """      attribute: s.attribute || '',
      chave: s.nome || s.chave || '',
      valor: s.valor_original ?? s.valor ?? '',
      unidade: s.unidade || '',
    })),
"""

SPEC_KEY_RETURN = """        return {
          ...spec,
          chave: value,
          attribute: match ? match.id : '',
          unidade: match?.unit || spec.unidade || '',
        };
"""

SET_SPEC_VALUE = """  const setSpecValue = (index, value) =>
    setForm((current) => ({
      ...current,
      specifications: current.specifications.map((spec, idx) =>
        idx === index ? { ...spec, valor: value } : spec
      ),
    }));

  const setSpecUnit = (index, value) =>
    setForm((current) => ({
      ...current,
      specifications: current.specifications.map((spec, idx) =>
        idx === index ? { ...spec, unidade: value } : spec
      ),
    }));
"""

COMBO_ITEM = """        .map((item) => ({
          attribute: item.attribute || '',
          chave: item.nome || item.key || '',
          valor: item.default_value || '',
          unidade: item.unidade || '',
        }))
"""

VALUE_FIELD = """                  <SpecValueField
                    value={spec.valor}
                    onChange={(next) => setSpecValue(index, next)}
                    unit={spec.unidade}
                    onUnitChange={(next) => setSpecUnit(index, next)}
                    unitGroups={unitGroups}
                    inputClassName={inputCls}
                    selectClassName={`${inputCls} !w-40`}
                  />
"""


def patch_section() -> str:
    text = _read(SECTION)

    text = _apply(
        text,
        r"import \{ PromptDialog \} from '\./dialogs';\n",
        IMPORTS,
        "ProductsSection.jsx: imports (PromptDialog)",
    )
    text = _apply(
        text,
        r"  const \[attrLoading, setAttrLoading\] = useState\(false\);\n",
        "  const [attrLoading, setAttrLoading] = useState(false);\n"
        "  const { groups: unitGroups } = useUnitCatalog();\n",
        "ProductsSection.jsx: hook useUnitCatalog",
    )
    text = _apply(
        text,
        r"      attribute: s\.attribute \|\| '',\n"
        r"      chave: s\.nome \|\| s\.chave \|\| '',\n"
        r"      valor: s\.valor \|\| '',\n"
        r"    \}\),\n",
        INITIAL_ROW,
        "ProductsSection.jsx: estado inicial da linha de spec",
    )
    text = _apply(
        text,
        r"      specifications: \[\.\.\.current\.specifications, \{ attribute: '', chave: '', valor: '' \}\],",
        "      specifications: [\n"
        "        ...current.specifications,\n"
        "        { attribute: '', chave: '', valor: '', unidade: '' },\n"
        "      ],",
        "ProductsSection.jsx: addSpec com unidade",
    )
    text = _apply(
        text,
        r"  const setSpecValue = \(index, value\) =>\n"
        r"    setForm\(\(current\) => \(\{\n"
        r"      \.\.\.current,\n"
        r"      specifications: current\.specifications\.map\(\(spec, idx\) =>\n"
        r"        idx === index \? \{ \.\.\.spec, valor: value \} : spec\n"
        r"      \),\n"
        r"    \}\)\);\n",
        SET_SPEC_VALUE,
        "ProductsSection.jsx: setSpecUnit",
    )
    text = _apply(
        text,
        r"        return \{ \.\.\.spec, chave: value, attribute: match \? match\.id : '' \};",
        SPEC_KEY_RETURN,
        "ProductsSection.jsx: setSpecKey herda a unidade do atributo",
    )
    text = _apply(
        text,
        r"        \.map\(\(item\) => \(\{\n"
        r"          attribute: item\.attribute \|\| '',\n"
        r"          chave: item\.nome \|\| item\.key \|\| '',\n"
        r"          valor: item\.default_value \|\| '',\n"
        r"        \}\)\)\n",
        COMBO_ITEM,
        "ProductsSection.jsx: applyCombo com unidade",
    )
    text = _apply(
        text,
        r"                  <input\n"
        r"                    className=\{inputCls\}\n"
        r"                    value=\{spec\.valor\}.*?/>\n",
        VALUE_FIELD,
        "ProductsSection.jsx: input do valor -> SpecValueField",
        DOTALL,
    )

    _write(SECTION, text)
    return "ProductsSection.jsx: campo número + combobox de unidade"


# --------------------------------------------------------------------------- #
# 5. migração nova
# --------------------------------------------------------------------------- #
MIGRATION_TEMPLATE = '''from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("products", "{last}"),
    ]

    operations = [
        migrations.AddField(
            model_name="productspecification",
            name="unit",
            field=models.CharField(
                blank=True,
                max_length=20,
                help_text=(
                    "Unidade escolhida no seletor (cm, L, kg, °C, BRL...). "
                    "Vazio = usa a unidade do atributo do catálogo."
                ),
            ),
        ),
    ]
'''


def write_migration() -> str:
    if not MIGRATIONS.exists():
        raise PatchError(f"pasta não encontrada: {MIGRATIONS}")

    numbers = []
    for path in MIGRATIONS.glob("*.py"):
        match = re.match(r"^(\d{4})_", path.name)
        if match:
            numbers.append((int(match.group(1)), path.stem))
    if not numbers:
        raise PatchError("nenhuma migração encontrada em products/migrations")

    last_number, last_name = max(numbers)
    target = MIGRATIONS / f"{last_number + 1:04d}_productspecification_unit.py"
    if target.exists():
        return f"migração já existe: {target.name}"

    target.write_text(MIGRATION_TEMPLATE.format(last=last_name), encoding="utf-8")
    return f"migração criada: {target.name} (depende de {last_name})"


def main() -> int:
    steps = [
        ("models.py", patch_models),
        ("serializers.py", patch_serializers),
        ("store.js", patch_store),
        ("ProductsSection.jsx", patch_section),
        ("migração", write_migration),
    ]

    for name, step in steps:
        try:
            print(f"[ok] {step()}")
        except PatchError as exc:
            print(f"[erro] {name}: {exc}", file=sys.stderr)
            print("Nada foi gravado além do que já apareceu como [ok].", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
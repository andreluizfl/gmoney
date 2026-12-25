"""Testes de autodetecção de região e idioma (frontend gmoney).

Pré-requisitos:
  pip install playwright pytest
  playwright install chromium
  docker compose up -d          # frontend em http://localhost:5173

Execução:
  pytest -q tests/test_regioes_idioma.py
"""

import json
import os
import re

import pytest
from playwright.sync_api import expect, sync_playwright

BASE_URL = os.getenv("BASE_URL", "http://localhost:5173")

# No navbar (desktop) existem dois gatilhos: índice 0 = Região, índice 1 = Idioma
MENU_TRIGGER = 'header button[aria-haspopup="listbox"]:visible'
OPTION = 'ul[role="listbox"] button[role="option"]'

NOTICE_RE = re.compile(
    r"(não está entre as regiões de comercialização|"
    r"isn't among our sales regions|"
    r"no está entre las regiones de comercialización)"
)


# ---------------------------------------------------------------- helpers

def js_navigator_languages(langs):
    """Força navigator.languages/language — é daqui que o app lê o país."""
    return (
        "(() => {\n"
        f"  const langs = {json.dumps(langs)};\n"
        "  Object.defineProperty(Navigator.prototype, 'languages', "
        "{ get: () => langs, configurable: true });\n"
        "  Object.defineProperty(Navigator.prototype, 'language', "
        "{ get: () => langs[0], configurable: true });\n"
        "})();\n"
    )


def js_seed_storage(values):
    """Semeia o localStorage antes do app subir (simula retorno / valor velho)."""
    if not values:
        return ""
    lines = ["(() => {", "  try {"]
    for k, v in values.items():
        lines.append(f"    localStorage.setItem({json.dumps(k)}, {json.dumps(v)});")
    lines += ["  } catch (e) {}", "})();"]
    return "\n".join(lines)


def new_context(browser, locale="pt-BR", languages=None, seed=None, extra_headers=None):
    ctx = browser.new_context(locale=locale, extra_http_headers=extra_headers or None)
    if languages is not None:
        ctx.add_init_script(js_navigator_languages(languages))
    if seed:
        ctx.add_init_script(js_seed_storage(seed))
    return ctx


def open_home(page):
    """Abre a home, espera a resposta de /markets/ e devolve os códigos do backend."""
    with page.expect_response(lambda r: "/markets/" in r.url) as info:
        page.goto(BASE_URL + "/", wait_until="domcontentloaded")
    try:
        return [m.get("code") for m in info.value.json()]
    except Exception:
        return []


def stored(page, key):
    return page.evaluate("(k) => localStorage.getItem(k)", key)


def wait_saved(page, key, expected, timeout=5000):
    page.wait_for_function(
        "([k, v]) => localStorage.getItem(k) === v",
        arg=[key, expected],
        timeout=timeout,
    )


def choose_market(page, text):
    page.locator(MENU_TRIGGER).nth(0).click()
    page.locator(OPTION).filter(has_text=text).first.click()


def choose_language(page, text):
    page.locator(MENU_TRIGGER).nth(1).click()
    page.locator(OPTION).filter(has_text=text).first.click()


def reload_and_capture_headers(page):
    """Recarrega e coleta os headers de todas as chamadas /api/ do reload."""
    captured = []

    def on_req(req):
        if "/api/" in req.url:
            captured.append(req.headers)

    page.on("request", on_req)
    with page.expect_response(lambda r: "/markets/" in r.url):
        page.reload(wait_until="domcontentloaded")
    page.wait_for_timeout(400)  # deixa as demais chamadas saírem
    page.remove_listener("request", on_req)
    return captured


def assert_all_headers(headers, name, expected):
    assert headers, "nenhuma chamada /api/ capturada no reload"
    values = {h.get(name) for h in headers}
    assert values == {expected}, f"{name} inesperado: {values}"


# ---------------------------------------------------------------- fixtures

@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch()  # headless=False para acompanhar no olho
        yield b
        b.close()


# ---------------------------------------------------------------- testes

def test_primeiro_acesso_ptbr_brasil(browser):
    ctx = new_context(browser, locale="pt-BR", languages=["pt-BR", "pt"])
    page = ctx.new_page()

    codes = open_home(page)
    assert "BR" in codes, f"backend sem BR: {codes}"

    wait_saved(page, "gmoney.market", "BR")
    wait_saved(page, "gmoney.locale", "pt-BR")
    assert page.evaluate("document.documentElement.lang") == "pt-BR"
    assert page.locator("header").get_by_text(NOTICE_RE).count() == 0

    # refresh não redetecta: headers seguem o que ficou gravado
    headers = reload_and_capture_headers(page)
    assert_all_headers(headers, "x-market", "BR")
    ctx.close()


def test_primeiro_acesso_franca_fora_das_regioes(browser):
    ctx = new_context(browser, locale="fr-FR", languages=["fr-FR", "fr"])
    page = ctx.new_page()

    open_home(page)

    # FR não é região de comercialização -> "Todos os países" + aviso
    wait_saved(page, "gmoney.market", "ALL")
    wait_saved(page, "gmoney.market.notice", "1")
    # regra (a): idioma nativo (francês) fora das opções -> inglês
    wait_saved(page, "gmoney.locale", "en")
    assert page.evaluate("document.documentElement.lang") == "en"
    expect(page.locator("header").get_by_text(NOTICE_RE)).to_be_visible()

    # refresh mantém ALL + aviso (não é reavaliado)
    headers = reload_and_capture_headers(page)
    assert stored(page, "gmoney.market") == "ALL"
    assert stored(page, "gmoney.market.notice") == "1"
    expect(page.locator("header").get_by_text(NOTICE_RE)).to_be_visible()
    assert_all_headers(headers, "x-market", "ALL")
    ctx.close()


def test_primeiro_acesso_eua(browser):
    ctx = new_context(browser, locale="en-US", languages=["en-US", "en"])
    page = ctx.new_page()

    codes = open_home(page)
    assert "US" in codes, f"backend sem US: {codes}"

    wait_saved(page, "gmoney.market", "US")
    wait_saved(page, "gmoney.locale", "en")
    assert page.evaluate("document.documentElement.lang") == "en"
    assert page.locator("header").get_by_text(NOTICE_RE).count() == 0
    ctx.close()


def test_escolha_manual_prevalece_apos_refresh(browser):
    ctx = new_context(browser, locale="pt-BR", languages=["pt-BR", "pt"])
    page = ctx.new_page()

    codes = open_home(page)
    assert {"BR", "US"} <= set(codes), f"mercados do backend: {codes}"
    wait_saved(page, "gmoney.market", "BR")
    wait_saved(page, "gmoney.locale", "pt-BR")

    # o usuário troca região e idioma manualmente
    choose_market(page, "Estados Unidos")
    wait_saved(page, "gmoney.market", "US")
    choose_language(page, "English")
    wait_saved(page, "gmoney.locale", "en")
    assert page.evaluate("document.documentElement.lang") == "en"

    # dois refreshes seguidos: nada volta para o valor autodetectado
    for _ in range(2):
        headers = reload_and_capture_headers(page)
        assert stored(page, "gmoney.market") == "US"
        assert stored(page, "gmoney.locale") == "en"
        assert page.evaluate("document.documentElement.lang") == "en"
        assert_all_headers(headers, "x-market", "US")
        assert_all_headers(headers, "accept-language", "en")
    ctx.close()


def test_escolha_manual_encerra_aviso_de_regiao(browser):
    ctx = new_context(browser, locale="fr-FR", languages=["fr-FR", "fr"])
    page = ctx.new_page()

    open_home(page)
    wait_saved(page, "gmoney.market", "ALL")
    wait_saved(page, "gmoney.market.notice", "1")
    expect(page.locator("header").get_by_text(NOTICE_RE)).to_be_visible()

    # escolhe Brasil pelo código da moeda (independe do nome no backend)
    choose_market(page, "BRL")
    wait_saved(page, "gmoney.market", "BR")
    expect(page.locator("header").get_by_text(NOTICE_RE)).to_have_count(0)
    assert stored(page, "gmoney.market.notice") is None

    # refresh: escolha mantida, aviso não volta, idioma 'en' continua
    headers = reload_and_capture_headers(page)
    assert stored(page, "gmoney.market") == "BR"
    assert stored(page, "gmoney.locale") == "en"
    expect(page.locator("header").get_by_text(NOTICE_RE)).to_have_count(0)
    assert_all_headers(headers, "x-market", "BR")
    ctx.close()


def test_regiao_e_idioma_sao_independentes(browser):
    ctx = new_context(browser, locale="es-ES", languages=["es-ES", "es"])
    page = ctx.new_page()

    codes = open_home(page)
    assert "ES" in codes, f"backend sem ES: {codes}"

    wait_saved(page, "gmoney.market", "ES")
    wait_saved(page, "gmoney.locale", "es")

    choose_language(page, "Português")
    wait_saved(page, "gmoney.locale", "pt-BR")
    assert stored(page, "gmoney.market") == "ES"  # região intacta

    reload_and_capture_headers(page)
    assert stored(page, "gmoney.locale") == "pt-BR"
    assert stored(page, "gmoney.market") == "ES"
    ctx.close()


def test_valor_salvo_invalido_redetecta_uma_vez(browser):
    # valor que não existe mais na lista de regiões (ex.: removido pelo admin)
    ctx = new_context(
        browser,
        locale="pt-BR",
        languages=["pt-BR", "pt"],
        seed={"gmoney.market": "JP"},
    )
    page = ctx.new_page()

    open_home(page)
    wait_saved(page, "gmoney.market", "BR")  # sobrescrito pela detecção
    assert stored(page, "gmoney.market.notice") is None
    ctx.close()


def test_headers_http_customizados_nao_alteram_deteccao(browser):
    """Prova que o mecanismo não olha IP nem header: só navigator.languages."""
    ctx = new_context(
        browser,
        locale="pt-BR",
        languages=["pt-BR", "pt"],
        extra_headers={
            "X-Forwarded-For": "88.120.10.5",
            "CF-IPCountry": "FR",
            "Accept-Language": "fr-FR,fr;q=0.9",
        },
    )
    page = ctx.new_page()

    open_home(page)

    # mesmo com headers "franceses", segue o navegador (pt-BR -> BR)
    wait_saved(page, "gmoney.market", "BR")
    wait_saved(page, "gmoney.locale", "pt-BR")
    assert page.locator("header").get_by_text(NOTICE_RE).count() == 0
    ctx.close()
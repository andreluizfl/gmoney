import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import {
  listGifts, createGift, updateGift, deleteGift,
  uploadGiftMedia, deleteGiftMedia, orderGiftMedia, updateGiftMedia,
  giftSituacao, giftGeneralLink, giftProductLink, formatDateTime,
} from '../../lib/store';
import {
  inputCls, labelCls, btnGold, btnGhost, Modal, SectionHeader, ErrorBox, PendingEndpoint,
} from './ui';
import { ConfirmDialog } from './dialogs';

const LIMITE_MIDIA = 10;
const MAX_IMAGEM_MB = 8;
const MAX_VIDEO_MB = 50;
const SEGUNDOS_MIN = 0.5;
const SEGUNDOS_MAX = 60;

const STATUS_OPTIONS = [
  { value: 'todos', label: 'Todos' },
  { value: 'Ativo', label: 'Ativo' },
  { value: 'Inativo', label: 'Inativo' },
  { value: 'Agendado', label: 'Agendado' },
  { value: 'Expirado', label: 'Expirado' },
];

const porPosicao = (a, b) => (a.position || 0) - (b.position || 0) || (a.id || 0) - (b.id || 0);
const chaveDe = (item) => (item.id !== undefined && item.id !== null ? item.id : item.key);

const paraInput = (iso) => (iso ? String(iso).slice(0, 16) : '');
const doInput = (valor) => (valor ? new Date(valor).toISOString() : null);
const megas = (bytes) => `${(Number(bytes || 0) / 1048576).toFixed(1)} MB`;
const segundosTexto = (valor) =>
  valor === null || valor === undefined ? '' : String(valor).replace('.', ',');

/* Link aceito: URL absoluta ou caminho interno do site. */
const linkValido = (valor) => !valor || /^(https?:\/\/|\/)/i.test(valor);

/* Nome amigável do tipo de mídia, usado no diálogo de exclusão. */
function nomeDaMidia(item) {
  if (item?.kind === 'video') return 'vídeo';
  if (item?.kind === 'gif') return 'GIF';
  return 'imagem';
}

/* Janela de campanha em texto curto: "22/12/26 08:00 → sem fim" */
function janela(g) {
  if (!g.starts_at && !g.ends_at) return 'sempre';
  const ini = g.starts_at ? formatDateTime(g.starts_at) : 'agora';
  const fim = g.ends_at ? formatDateTime(g.ends_at) : 'sem fim';
  return `${ini} → ${fim}`;
}

const CORES_SITUACAO = {
  Ativo: 'border-green-800 bg-green-950/40 text-green-300',
  Agendado: 'border-[#D4AF37]/60 bg-[#D4AF37]/10 text-[#D4AF37]',
  Expirado: 'border-neutral-700 bg-neutral-900 text-neutral-400',
  Inativo: 'border-neutral-700 bg-neutral-900 text-neutral-500',
};

/* Reduz a imagem no navegador antes de subir — o servidor redimensiona de novo.
   Vídeo e GIF passam direto. */
async function encolherImagem(file, maxSide = 1920) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const lado = Math.max(bitmap.width, bitmap.height);
    if (lado <= maxSide) return file;
    const escala = maxSide / lado;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
    if (!blob) return file;
    return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

function MidiaCard({
  item, indice, total, onMover, onRemover, onMeta, ocupado, linkPadrao, temLinkGeral,
  arrastando, sobre, onDragStart, onDragOver, onDrop, onDragEnd,
}) {
  const [alt, setAlt] = useState(item.alt_text || '');
  const [legenda, setLegenda] = useState(item.caption || '');
  const [segundos, setSegundos] = useState(segundosTexto(item.display_seconds));
  const [link, setLink] = useState(item.link || '');

  const chave = chaveDe(item);
  const ehVideo = item.kind === 'video';
  const preview = item.preview || item.url || '';
  const poster = item.poster_url || '';
  const arrastandoEste = arrastando === chave;
  const alvoDeSolta = sobre === chave && arrastando !== null && !arrastandoEste;

  function confirmarTempo() {
    const bruto = segundos.trim().replace(',', '.');
    if (bruto === '') {
      onMeta(item, { display_seconds: null });
      return;
    }
    const valor = Number(bruto);
    onMeta(item, { display_seconds: Number.isFinite(valor) ? valor : null });
  }

  function confirmarLink() {
    const valor = link.trim();
    if (!linkValido(valor)) {
      onMeta(item, { __erro: 'Link inválido: use https://... ou um caminho interno (/produtos?q=...).' });
      return;
    }
    onMeta(item, { link: valor });
  }

  const dicaLink = link
    ? 'Este frame abre o endereço informado.'
    : temLinkGeral
    ? 'Vazio = abre o link geral do presente.'
    : linkPadrao
    ? 'Vazio = abre a página do produto do presente.'
    : 'Vazio = usa a primeira oferta de afiliado, se houver.';

  return (
    <div
      onDragOver={(e) => onDragOver(e, chave)}
      onDrop={(e) => onDrop(e, chave)}
      className={`flex gap-3 rounded-lg border p-3 transition ${
        alvoDeSolta
          ? 'border-[#D4AF37] bg-[#D4AF37]/10'
          : 'border-neutral-800 bg-neutral-950/60'
      } ${arrastandoEste ? 'opacity-40' : ''}`}
    >
      {/* ALÇA DE ARRASTE — a ordem dos cards é a ordem de exibição */}
      <div
        draggable={!ocupado}
        onDragStart={(e) => onDragStart(e, chave)}
        onDragEnd={onDragEnd}
        title="Arraste para reordenar"
        aria-label={`Reordenar mídia ${indice + 1}`}
        className={`flex w-6 shrink-0 items-center justify-center rounded border border-neutral-800 text-neutral-500 transition ${
          ocupado
            ? 'cursor-not-allowed opacity-40'
            : 'cursor-grab hover:border-[#D4AF37]/60 hover:text-[#D4AF37] active:cursor-grabbing'
        }`}
      >
        <GripVertical className="h-4 w-4" strokeWidth={1.75} />
      </div>

      <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900">
        {ehVideo ? (
          poster ? (
            <img src={poster} alt="" className="h-full w-full object-cover" />
          ) : (
            <video src={preview} className="h-full w-full object-cover" muted playsInline />
          )
        ) : preview ? (
          <img src={preview} alt="" className="h-full w-full object-cover" />
        ) : null}
        <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 text-[10px] font-semibold text-white">
          {indice + 1}
        </span>
        <span className="absolute right-1 top-1 rounded bg-black/70 px-1.5 text-[10px] uppercase text-neutral-300">
          {item.kind}
        </span>
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        {/* LEGENDA — é o texto que aparece abaixo do título do presente no site */}
        <div>
          <label className={labelCls}>Legenda do frame (aparece abaixo do título no site)</label>
          <input
            className={inputCls}
            value={legenda}
            onChange={(e) => setLegenda(e.target.value)}
            onBlur={() => onMeta(item, { caption: legenda })}
            placeholder="Ex.: Modelo 431 L inox"
          />
        </div>

        <input
          className={inputCls}
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          onBlur={() => onMeta(item, { alt_text: alt })}
          placeholder="Texto alternativo (acessibilidade e SEO — não aparece na tela)"
        />

        {/* LINK DESTE FRAME (vazio = link geral do presente) */}
        <div>
          <label className={labelCls}>Link deste frame (abre em nova aba)</label>
          <div className="flex gap-2">
            <input
              className={inputCls}
              value={link}
              onChange={(e) => setLink(e.target.value)}
              onBlur={confirmarLink}
              placeholder={linkPadrao || '/produtos?q=Nome do produto ou https://...'}
            />
            {linkPadrao && link !== linkPadrao && (
              <button
                type="button"
                onClick={() => {
                  setLink(linkPadrao);
                  onMeta(item, { link: linkPadrao });
                }}
                className="shrink-0 rounded-lg border border-neutral-700 px-3 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
                title="Usar o link padrão do presente"
              >
                Usar padrão
              </button>
            )}
            {link && (
              <button
                type="button"
                onClick={() => {
                  setLink('');
                  onMeta(item, { link: '' });
                }}
                className="shrink-0 rounded-lg border border-neutral-700 px-3 text-xs text-neutral-300 transition hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
                title="Deixar vazio para herdar o link geral do presente"
              >
                Limpar
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-neutral-600">{dicaLink}</p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36">
            <label className={labelCls}>Tempo de exibição (s)</label>
            <input
              type="text"
              inputMode="decimal"
              className={inputCls}
              value={segundos}
              onChange={(e) => setSegundos(e.target.value)}
              onBlur={confirmarTempo}
              placeholder="5"
            />
          </div>
          <p className="pb-2 text-[11px] text-neutral-500">
            {item.width ? `${item.width}×${item.height}px` : ''}
            {item.duration_ms ? ` · vídeo ${(item.duration_ms / 1000).toFixed(1)}s` : ''}
            {item.size_bytes ? ` · ${megas(item.size_bytes)}` : ''}
            {item.display_seconds != null
              ? ` · ${segundosTexto(item.display_seconds)}s na tela`
              : ' · tempo padrão do carrossel'}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <button
          type="button"
          disabled={ocupado || indice === 0}
          onClick={() => onMover(indice, -1)}
          className="rounded border border-neutral-700 px-2 text-xs text-neutral-400 disabled:opacity-30"
          title="Mover para cima"
        >
          ↑
        </button>
        <button
          type="button"
          disabled={ocupado || indice === total - 1}
          onClick={() => onMover(indice, 1)}
          className="rounded border border-neutral-700 px-2 text-xs text-neutral-400 disabled:opacity-30"
          title="Mover para baixo"
        >
          ↓
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => onRemover(item)}
          className="rounded border border-red-900 px-2 text-xs text-red-400 disabled:opacity-30"
          title="Remover mídia"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- formulário ------------------------------- */

function GiftForm({ gift, onCancel, onSaved }) {
  const [atual, setAtual] = useState(gift || null);
  const [form, setForm] = useState(() => ({
    title: gift?.title || '',
    description: gift?.description || '',
    badge: gift?.badge || '',
    cta_label: gift?.cta_label || '',
    link: gift?.link || '',
    is_active: gift ? gift.is_active !== false : true,
    starts_at: paraInput(gift?.starts_at),
    ends_at: paraInput(gift?.ends_at),
  }));
  const [media, setMedia] = useState(() => [...(gift?.media || [])].sort(porPosicao));
  const [pendentes, setPendentes] = useState([]); // mídias escolhidas antes de o presente existir
  const [enviando, setEnviando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const [removendo, setRemovendo] = useState(null); // mídia aguardando confirmação
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeErr, setRemoveErr] = useState(null);
  const arquivosRef = useRef(null);
  const urlsRef = useRef([]);

  const slug = atual?.slug || '';
  const totalMidias = media.length + pendentes.length;

  /* Link efetivo dos frames: link geral do presente -> página do produto. */
  const linkGeral = giftGeneralLink({ link: form.link });
  const linkPadrao = useMemo(
    () => linkGeral || giftProductLink(atual),
    [linkGeral, atual]
  );

  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function adicionarArquivos(lista) {
    setErro(null);
    const arquivos = Array.from(lista || []);
    if (!arquivos.length) return;

    if (totalMidias + arquivos.length > LIMITE_MIDIA) {
      setErro(`Cada presente aceita até ${LIMITE_MIDIA} mídias (imagens, GIFs ou vídeos).`);
      return;
    }

    for (const arquivo of arquivos) {
      const ehVideo = arquivo.type.startsWith('video/');
      const limite = ehVideo ? MAX_VIDEO_MB : MAX_IMAGEM_MB;
      if (arquivo.size > limite * 1024 * 1024) {
        setErro(`${arquivo.name}: acima do limite de ${limite} MB.`);
        continue;
      }

      if (!slug) {
        const url = URL.createObjectURL(arquivo);
        urlsRef.current.push(url);
        setPendentes((p) => [
          ...p,
          {
            key: `p${Date.now()}${p.length}`,
            file: arquivo,
            preview: url,
            kind: ehVideo ? 'video' : arquivo.type === 'image/gif' ? 'gif' : 'image',
            alt_text: '',
            caption: '',
            link: '',
            display_seconds: null,
            position: media.length + p.length,
          },
        ]);
        continue;
      }

      setEnviando(true);
      try {
        const pronto = ehVideo ? arquivo : await encolherImagem(arquivo);
        // entra no fim da fila: a ordem de exibição é a ordem dos cards
        const criada = await uploadGiftMedia(slug, pronto, { position: media.length });
        setMedia((m) => [...m, criada].sort(porPosicao));
      } catch (e) {
        setErro(e);
      } finally {
        setEnviando(false);
      }
    }
  }

  /* --------------------------- ordenação (ordem = exibição) --------------------------- */

  async function aplicarOrdem(lista) {
    const renumerada = lista.map((m, i) => ({ ...m, position: i }));

    if (!slug) {
      setPendentes(renumerada);
      return;
    }

    const anterior = media;
    setMedia(renumerada);
    setEnviando(true);
    setErro(null);
    try {
      await orderGiftMedia(slug, renumerada.map((m) => m.id));
    } catch (e) {
      setMedia(anterior); // volta ao estado anterior se o servidor recusar
      setErro(e);
    } finally {
      setEnviando(false);
    }
  }

  function mover(indice, direcao) {
    const alvo = indice + direcao;
    const lista = slug ? [...media] : [...pendentes];
    if (alvo < 0 || alvo >= lista.length) return;
    [lista[indice], lista[alvo]] = [lista[alvo], lista[indice]];
    aplicarOrdem(lista);
  }

  function iniciarArraste(e, chave) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(chave));
    setArrastando(chave);
  }

  function passarSobre(e, chave) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (sobre !== chave) setSobre(chave);
  }

  function soltar(e, chave) {
    e.preventDefault();
    const origem = arrastando;
    setArrastando(null);
    setSobre(null);
    if (origem === null || origem === undefined || origem === chave) return;

    const lista = slug ? [...media] : [...pendentes];
    const de = lista.findIndex((x) => chaveDe(x) === origem);
    const para = lista.findIndex((x) => chaveDe(x) === chave);
    if (de < 0 || para < 0 || de === para) return;

    const [movido] = lista.splice(de, 1);
    lista.splice(para, 0, movido);
    aplicarOrdem(lista);
  }

  function encerrarArraste() {
    setArrastando(null);
    setSobre(null);
  }

  /* ----------------------------------- ações ----------------------------------- */

  /* O ✕ do card só ABRE a confirmação; a exclusão acontece em confirmarRemocao. */
  function pedirRemocao(item) {
    setErro(null);
    setRemoveErr(null);
    setRemovendo(item);
  }

  function cancelarRemocao() {
    if (removeBusy) return;
    setRemovendo(null);
    setRemoveErr(null);
  }

  async function confirmarRemocao() {
    if (!removendo || removeBusy) return;
    const item = removendo;
    setRemoveErr(null);
    setRemoveBusy(true);
    try {
      if (!slug || item.key) {
        setPendentes((p) => p.filter((x) => x.key !== item.key));
        if (item.preview) URL.revokeObjectURL(item.preview);
      } else {
        await deleteGiftMedia(slug, item.id);
        setMedia((m) => m.filter((x) => x.id !== item.id));
      }
      setRemovendo(null);
    } catch (e) {
      setRemoveErr(e); // mantém o diálogo aberto mostrando o erro
    } finally {
      setRemoveBusy(false);
    }
  }

  async function salvarMeta(item, patch) {
    if (patch.__erro) {
      setErro(patch.__erro);
      return;
    }
    if ('display_seconds' in patch) {
      const v = patch.display_seconds;
      if (v !== null && (typeof v !== 'number' || v < SEGUNDOS_MIN || v > SEGUNDOS_MAX)) {
        setErro(
          `Tempo de exibição inválido: use entre ${SEGUNDOS_MIN} e ${SEGUNDOS_MAX} segundos (ex.: 2,5).`
        );
        return;
      }
      setErro(null);
    }
    if ('link' in patch) setErro(null);
    if ('caption' in patch) setErro(null);

    if (!slug || item.key) {
      setPendentes((p) => p.map((x) => (x.key === item.key ? { ...x, ...patch } : x)));
      return;
    }
    try {
      const atualizada = await updateGiftMedia(slug, item.id, patch);
      setMedia((m) => m.map((x) => (x.id === item.id ? atualizada : x)));
    } catch (e) {
      setErro(e);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setErro(null);
    if (!form.title.trim()) {
      setErro('Informe o título do presente.');
      return;
    }
    if (!linkValido(form.link.trim())) {
      setErro('Link geral inválido: use https://... ou um caminho interno (/produtos?q=...).');
      return;
    }

    const inicio = doInput(form.starts_at);
    const fim = doInput(form.ends_at);
    if (inicio && fim && new Date(fim) <= new Date(inicio)) {
      setErro('"Termina em" precisa ser depois de "Começa em".');
      return;
    }

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      badge: form.badge.trim(),
      cta_label: form.cta_label.trim(),
      link: form.link.trim(),
      is_active: Boolean(form.is_active),
      starts_at: inicio,
      ends_at: fim,
    };

    setSalvando(true);
    try {
      const salvo = atual ? await updateGift(atual.slug, payload) : await createGift(payload);
      setAtual(salvo);
      const slugFinal = salvo?.slug || atual?.slug;

      // mídias escolhidas antes de o presente existir, na ordem dos cards
      for (const p of pendentes) {
        setEnviando(true);
        const pronto = p.kind === 'video' ? p.file : await encolherImagem(p.file);
        const criada = await uploadGiftMedia(slugFinal, pronto, {
          alt_text: p.alt_text,
          caption: p.caption,
          link: p.link || '',
          position: p.position,
          display_seconds: p.display_seconds,
        });
        setMedia((m) => [...m, criada].sort(porPosicao));
        setPendentes((atualP) => atualP.filter((x) => x.key !== p.key));
        setEnviando(false);
      }

      onSaved(atual ? 'Presente atualizado.' : 'Presente criado com sucesso.');
    } catch (e2) {
      setErro(e2);
    } finally {
      setEnviando(false);
      setSalvando(false);
    }
  }

  const lista = slug ? media : pendentes;
  const removendoPendente = Boolean(removendo?.key);

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorBox error={erro} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelCls}>Título *</label>
          <input className={inputCls} value={form.title} onChange={(e) => set('title', e.target.value)} />
          <p className="mt-1 text-[11px] text-neutral-500">
            A linha abaixo do título no site é a legenda do frame (definida em cada mídia).
          </p>
        </div>
        <div>
          <label className={labelCls}>Selo (badge)</label>
          <input
            className={inputCls}
            value={form.badge}
            onChange={(e) => set('badge', e.target.value)}
            placeholder="Oferta do dia"
          />
        </div>
        <div>
          <label className={labelCls}>Texto do botão (CTA)</label>
          <input
            className={inputCls}
            value={form.cta_label}
            onChange={(e) => set('cta_label', e.target.value)}
            placeholder="Ver oferta"
          />
        </div>

        {/* LINK GERAL */}
        <div className="sm:col-span-2 rounded-xl border border-neutral-800 p-4">
          <label className={labelCls}>Link geral do presente (fallback dos frames)</label>
          <input
            className={inputCls}
            value={form.link}
            onChange={(e) => set('link', e.target.value)}
            placeholder="/produtos?q=Nome do produto ou https://..."
          />
          <p className="mt-1 text-[11px] text-neutral-500">
            Usado quando o frame (imagem ou vídeo) não tem link próprio. Aceita URL absoluta
            (https://...) ou caminho interno (/produtos?q=...). Abre em nova aba. Vazio = cada
            frame cai na página do produto do presente; sem produto, na primeira oferta de
            afiliado.
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>Descrição</label>
          <textarea
            rows={3}
            className={inputCls}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </div>

        {/* CAMPANHA */}
        <div className="sm:col-span-2 rounded-xl border border-neutral-800 p-4">
          <p className="text-sm font-semibold text-white">Campanha (janela de exibição)</p>
          <p className="mb-3 text-[11px] text-neutral-500">
            Antes de "Começa em" e depois de "Termina em" o presente não aparece no site. Deixe
            "Termina em" vazio para ficar disponível por tempo indefinido — nesse caso ele só sai do
            ar quando você desmarcar "Ativo no site".
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Começa em</label>
              <input
                type="datetime-local"
                className={inputCls}
                value={form.starts_at}
                onChange={(e) => set('starts_at', e.target.value)}
              />
            </div>
            <div>
              <label className={labelCls}>Termina em</label>
              <input
                type="datetime-local"
                className={inputCls}
                value={form.ends_at}
                onChange={(e) => set('ends_at', e.target.value)}
              />
            </div>
          </div>
          <p className="mt-2 text-[11px] text-neutral-500">
            Situação atual:{' '}
            <strong className="text-neutral-300">
              {giftSituacao({
                is_active: form.is_active,
                starts_at: doInput(form.starts_at),
                ends_at: doInput(form.ends_at),
              })}
            </strong>
          </p>
        </div>
      </div>

      {/* MÍDIAS */}
      <div className="rounded-xl border border-neutral-800 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-white">Fotos e vídeos</p>
            <p className="text-[11px] text-neutral-500">
              {totalMidias}/{LIMITE_MIDIA} · imagens até {MAX_IMAGEM_MB} MB, vídeos até {MAX_VIDEO_MB} MB e 30 s.
              O servidor redimensiona tudo antes de gravar. Arraste pelo ⋮⋮ para mudar a ordem de
              exibição; o nº no canto de cada card é a posição no carrossel. Tempo em branco = padrão.
              Link do frame em branco = usa o link geral do presente. A legenda do frame aparece
              abaixo do título do presente no site.
            </p>
          </div>
          <button
            type="button"
            onClick={() => arquivosRef.current?.click()}
            disabled={enviando || totalMidias >= LIMITE_MIDIA}
            className={`${btnGhost} disabled:opacity-50`}
          >
            {enviando ? 'Enviando...' : '+ Adicionar mídia'}
          </button>
          <input
            ref={arquivosRef}
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            onChange={(e) => {
              adicionarArquivos(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <div className="space-y-2">
          {lista.map((item, i) => (
            <MidiaCard
              key={chaveDe(item)}
              item={item}
              indice={i}
              total={lista.length}
              linkPadrao={linkPadrao}
              temLinkGeral={Boolean(linkGeral)}
              onMover={mover}
              onRemover={pedirRemocao}
              onMeta={salvarMeta}
              ocupado={enviando}
              arrastando={arrastando}
              sobre={sobre}
              onDragStart={iniciarArraste}
              onDragOver={passarSobre}
              onDrop={soltar}
              onDragEnd={encerrarArraste}
            />
          ))}
          {totalMidias === 0 && (
            <p className="rounded-lg border border-dashed border-neutral-800 p-4 text-center text-xs text-neutral-500">
              Nenhuma mídia ainda. A primeira da lista é a capa do presente.
            </p>
          )}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-neutral-300">
        <input
          type="checkbox"
          checked={form.is_active}
          onChange={(e) => set('is_active', e.target.checked)}
          className="h-4 w-4 accent-[#D4AF37]"
        />
        Ativo no site
      </label>

      <div className="flex gap-3">
        <button type="submit" disabled={salvando || enviando} className={btnGold}>
          {salvando ? 'Salvando...' : atual ? 'Salvar alterações' : 'Criar presente'}
        </button>
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancelar
        </button>
      </div>

      {/* CONFIRMAÇÃO DE EXCLUSÃO DA MÍDIA — mesmo ConfirmDialog da exclusão do presente */}
      {removendo && (
        <ConfirmDialog
          title={`Remover ${nomeDaMidia(removendo)}`}
          message={
            <>
              Tem certeza que deseja remover esta {nomeDaMidia(removendo)}
              {removendo.alt_text ? (
                <>
                  {' '}
                  (<strong className="text-white">{removendo.alt_text}</strong>)
                </>
              ) : null}{' '}
              do presente?
            </>
          }
          detail={
            removendoPendente
              ? 'Ela ainda não foi enviada ao servidor e será apenas retirada da lista antes de salvar.'
              : 'O arquivo será apagado do servidor e sai do carrossel. Esta ação não pode ser desfeita.'
          }
          confirmLabel={`Remover ${nomeDaMidia(removendo)}`}
          busyLabel="Removendo..."
          busy={removeBusy}
          error={removeErr}
          onCancel={cancelarRemocao}
          onConfirm={confirmarRemocao}
        />
      )}
    </form>
  );
}

/* -------------------------------- listagem -------------------------------- */

export default function GiftsSection() {
  const { data, loading, error, reload } = useAsync(() => listGifts(), []);
  const [abrindo, setAbrindo] = useState(undefined); // undefined | null | gift
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState(null);

  /* Filtros e ordenação da lista */
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [ordemBusy, setOrdemBusy] = useState(null);

  /* A ordem é a `position`: o presente novo entra por último e o editor
     reordena pelas setas ↑/↓. */
  const ordenados = useMemo(
    () =>
      [...(data || [])].sort(
        (a, b) =>
          (a.position ?? 0) - (b.position ?? 0) ||
          String(a.title).localeCompare(String(b.title), 'pt-BR')
      ),
    [data]
  );

  const lista = useMemo(() => {
    let itens = ordenados;

    if (statusFilter !== 'todos') {
      itens = itens.filter((g) => giftSituacao(g) === statusFilter);
    }

    const termo = search.trim().toLowerCase();
    if (termo) itens = itens.filter((g) => String(g.title || '').toLowerCase().includes(termo));

    return itens;
  }, [ordenados, statusFilter, search]);

  const hasFilter = statusFilter !== 'todos' || Boolean(search.trim());

  function limparFiltros() {
    setSearch('');
    setStatusFilter('todos');
  }

  const pending = error && (error.status === 404 || error.status === 405);

  if (pending) {
    return (
      <section className="space-y-4">
        <SectionHeader
          title="Presentes"
          subtitle="Itens do carrossel da Home e da página Presentes."
        />
        <PendingEndpoint
          path="/api/gifts/"
          expected={['slug', 'title', 'link', 'media[]', 'is_active', 'starts_at', 'ends_at']}
        />
      </section>
    );
  }

  function flash(texto) {
    setMsg(texto);
    setTimeout(() => setMsg(''), 3000);
  }

  function pedirExclusao(g) {
    setErr(null);
    setDeleteErr(null);
    setDeleting(g);
  }

  function cancelarExclusao() {
    if (deleteBusy) return;
    setDeleting(null);
    setDeleteErr(null);
  }

  async function confirmarExclusao() {
    if (!deleting || deleteBusy) return;
    setDeleteErr(null);
    setDeleteBusy(true);
    try {
      await deleteGift(deleting.slug);
      setDeleting(null);
      flash('Presente excluído.');
      reload();
    } catch (e2) {
      setDeleteErr(e2);
    } finally {
      setDeleteBusy(false);
    }
  }

  /* Troca a posição de dois presentes vizinhos: a ordem vale para o carrossel. */
  async function mover(gift, direcao) {
    const indice = ordenados.findIndex((g) => g.id === gift.id);
    const alvo = ordenados[indice + direcao];
    if (indice < 0 || !alvo) return;

    setErr(null);
    setOrdemBusy(gift.id);
    try {
      await updateGift(gift.slug, { position: indice + direcao });
      await updateGift(alvo.slug, { position: indice });
      reload();
    } catch (e2) {
      setErr(e2);
    } finally {
      setOrdemBusy(null);
    }
  }

  return (
    <section className="space-y-6">
      <SectionHeader
        title="Presentes"
        subtitle={
          hasFilter
            ? `${lista.length} de ${ordenados.length} presente(s)`
            : 'Os presentes ativos e dentro da janela de campanha aparecem no carrossel da Home e na página Presentes.'
        }
        action={
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar presente..."
              className="w-44 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button onClick={() => setAbrindo(null)} className={btnGold}>
              + Novo presente
            </button>
          </div>
        }
      />

      {/* FILTROS */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <fieldset className="flex flex-wrap items-center gap-3">
          <legend className="sr-only">Situação</legend>
          Situação
          {STATUS_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                statusFilter === option.value
                  ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                  : 'border-neutral-700 text-neutral-400 hover:border-[#D4AF37]/50'
              }`}
            >
              <input
                type="radio"
                name="filter-gift-status"
                value={option.value}
                checked={statusFilter === option.value}
                onChange={() => setStatusFilter(option.value)}
                className="h-3.5 w-3.5 accent-[#D4AF37]"
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        {hasFilter && (
          <button
            type="button"
            onClick={limparFiltros}
            className="shrink-0 text-xs text-neutral-400 underline underline-offset-4 transition hover:text-[#D4AF37]"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {msg && <p className="text-xs text-green-400">{msg}</p>}
      <ErrorBox error={err || error} />

      {loading ? (
        <p className="text-sm text-neutral-500">Carregando presentes...</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-xs text-neutral-500">
                <th className="py-2 pl-4 pr-3">Presente</th>
                <th className="py-2 pr-3">Mídias</th>
                <th className="py-2 pr-3">Campanha</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Ordem</th>
                <th className="py-2 pr-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((g) => {
                const midias = [...(g.media || [])].sort(porPosicao);
                const capa = midias[0];
                const thumb = capa?.poster_url || (capa?.kind === 'video' ? '' : capa?.url || '');
                const sit = giftSituacao(g);
                const indice = ordenados.findIndex((x) => x.id === g.id);
                return (
                  <tr key={g.id} className="border-b border-neutral-900 hover:bg-neutral-900/40">
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                          {thumb ? (
                            <img src={thumb} alt="" className="h-full w-full object-cover" />
                          ) : capa?.url ? (
                            <video src={capa.url} className="h-full w-full object-cover" muted playsInline />
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <p className="text-neutral-100">{g.title}</p>
                          <p className="font-mono text-[11px] text-neutral-500">{g.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-neutral-400">{midias.length}</td>
                    <td className="py-3 pr-3 text-xs text-neutral-400">{janela(g)}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] ${
                          CORES_SITUACAO[sit] || 'border-neutral-700 bg-neutral-900 text-neutral-400'
                        }`}
                      >
                        {sit}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => mover(g, -1)}
                        disabled={ordemBusy !== null || indice <= 0}
                        title="Mover para cima (aparece antes no carrossel)"
                        className="rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-400 disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => mover(g, 1)}
                        disabled={ordemBusy !== null || indice >= ordenados.length - 1}
                        title="Mover para baixo (aparece depois no carrossel)"
                        className="ml-1 rounded border border-neutral-700 px-2 py-0.5 text-xs text-neutral-400 disabled:opacity-30"
                      >
                        ↓
                      </button>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right">
                      <button
                        onClick={() => setAbrindo(g)}
                        className="mr-3 text-xs text-[#D4AF37] hover:text-[#e6c352]"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => pedirExclusao(g)}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                );
              })}
              {lista.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-neutral-500">
                    {ordenados.length === 0
                      ? 'Nenhum presente cadastrado.'
                      : 'Nenhum presente encontrado com os filtros aplicados.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {abrindo !== undefined && (
        <Modal
          title={abrindo ? 'Editar presente' : 'Novo presente'}
          onClose={() => setAbrindo(undefined)}
          wide
        >
          <GiftForm
            gift={abrindo}
            onCancel={() => setAbrindo(undefined)}
            onSaved={(texto) => {
              setAbrindo(undefined);
              flash(texto);
              reload();
            }}
          />
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Excluir presente"
          message={
            <>
              Tem certeza que deseja excluir o presente{' '}
              <strong className="text-white">{deleting.title}</strong>?
            </>
          }
          detail="Ele sai do carrossel e da página Presentes, e as imagens e vídeos dele são apagados do servidor. Esta ação não pode ser desfeita."
          confirmLabel="Excluir presente"
          busyLabel="Excluindo..."
          busy={deleteBusy}
          error={deleteErr}
          onCancel={cancelarExclusao}
          onConfirm={confirmarExclusao}
        />
      )}
    </section>
  );
}
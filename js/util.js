// Utilitários gerais (datas, HTML, avisos, modais, CSV)

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const pad = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseData = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

export const hoje = () => isoLocal(new Date());
export function addDias(iso, n) { const d = parseData(iso); d.setDate(d.getDate() + n); return isoLocal(d); }
export function inicioMes(iso = hoje()) { return iso.slice(0, 8) + '01'; }
export function fmtData(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
export function diaSemana(iso) {
  return parseData(iso).toLocaleDateString('pt-BR', { weekday: 'long' });
}
export function fmtDataHora(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const paraMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

/** Horários de início das sessões de um período (fim exclusivo): 08:00–12:00 → 08:00 … 11:30 */
export function gerarHorarios({ inicio, fim }, intervaloMin) {
  const out = [];
  for (let t = paraMin(inicio); t + intervaloMin <= paraMin(fim); t += intervaloMin) out.push(`${pad(Math.floor(t / 60))}:${pad(t % 60)}`);
  return out;
}

export const mesAtual = (iso = hoje()) => iso.slice(0, 7);
export function nomeMes(ym) {
  const [y, m] = ym.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function toast(msg, tipo = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.textContent = msg;
  box.append(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 6000 : 2500);
}

/**
 * Modal simples. Sem `campo` devolve true/null; com `campo` devolve o texto digitado ou null.
 * campo: { tipo: 'textarea' | 'time' | 'text', label, valor, obrigatorio }
 */
export function modal({ titulo, html = '', confirmar = 'OK', cancelar = 'Cancelar', campo = null, perigo = false }) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'modal-ov';
    const input = !campo ? '' : campo.tipo === 'textarea'
      ? `<textarea rows="3">${esc(campo.valor || '')}</textarea>`
      : `<input type="${campo.tipo || 'text'}" value="${esc(campo.valor || '')}">`;
    ov.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
        <h3>${esc(titulo)}</h3>
        ${html ? `<div class="modal-corpo">${html}</div>` : ''}
        ${campo ? `<label class="campo"><span>${esc(campo.label)}</span>${input}</label>` : ''}
        <div class="modal-acoes">
          ${cancelar ? `<button type="button" class="btn" data-x="n">${esc(cancelar)}</button>` : ''}
          <button type="button" class="btn ${perigo ? 'btn-perigo' : 'btn-pri'}" data-x="s">${esc(confirmar)}</button>
        </div>
      </div>`;
    document.body.append(ov);
    const inp = ov.querySelector('textarea, input');
    (inp || ov.querySelector('[data-x=s]')).focus();
    const fim = v => { ov.remove(); resolve(v); };
    const ok = () => {
      if (!campo) return fim(true);
      const v = inp.value.trim();
      if (campo.obrigatorio && !v) { inp.classList.add('erro'); inp.focus(); return; }
      fim(v);
    };
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.dataset.x === 'n') fim(null);
      else if (e.target.dataset.x === 's') ok();
    });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape') fim(null);
      if (e.key === 'Enter' && campo && campo.tipo !== 'textarea') ok();
    });
  });
}

export function baixarCSV(nomeArquivo, linhas) {
  const cel = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + linhas.map(l => l.map(cel).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nomeArquivo });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function resumo(atends) {
  const r = { realizado: 0, falta: 0, cancelado: 0, pendente: 0, reposicao: 0, total: 0 };
  for (const a of atends) {
    r[a.status] = (r[a.status] || 0) + 1;
    if (a.reposicao) r.reposicao++;
    if (a.status === 'realizado') r.total += Number(a.qtde) || 0;
  }
  return r;
}

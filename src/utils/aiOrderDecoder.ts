import { Product } from '../types';
import { AIDecodedItemPayload } from './whatsappOrderParser';

/**
 * Decodificador de pedidos por IA (Gemini).
 *
 * No APK não existe servidor: a rota /api/decode-whatsapp só funciona dentro do
 * AI Studio. Por isso o app chama a API do Gemini direto do celular, usando a
 * chave que o próprio dono cola em "Configurar IA" (fica salva só no aparelho).
 * Sem chave, tenta a rota do servidor (preview do AI Studio) e, se não houver,
 * quem resolve é o motor offline.
 */

const KEY_STORAGE = 'orcafacil_gemini_key';
const MODEL_STORAGE = 'orcafacil_gemini_model';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export class AIKeyMissingError extends Error {
  constructor() {
    super('Chave da IA não configurada.');
  }
}

export interface AIDecodeResult {
  woodSpecies: string;
  items: AIDecodedItemPayload[];
  via: 'gemini' | 'server';
}

export function getGeminiKey(): string {
  try {
    return (localStorage.getItem(KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setGeminiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(KEY_STORAGE, clean);
    else localStorage.removeItem(KEY_STORAGE);
    localStorage.removeItem(MODEL_STORAGE);
  } catch {
    /* armazenamento indisponível */
  }
}

export const AI_SYSTEM_INSTRUCTION =
  'Você é um especialista técnico em madeireira e serraria brasileira. Interprete pedidos informais de clientes ' +
  '(WhatsApp, áudio transcrito, erros de digitação, gírias regionais como pecinha, ripinha, ripão, caibrinho, morão, ' +
  'estaca, tora, prancha, tábua, régua, porteira, mesa rústica). Frações faladas: "4 metros e meio" = 4.5, ' +
  '"meia dúzia" = 6, "2 dúzias" = 24. "12 peças 11x6 de 4m" são 12 peças com 4m cada (NÃO 4 metros corridos). ' +
  'Só use isLinearOrder=true quando o cliente pedir metragem total sem tamanho de peça (ex: "300m de ripão"). ' +
  'Cruze cada item com o CATÁLOGO da serraria e preencha productCode com o código do produto que melhor ' +
  'corresponde (mesmo tipo e bitola). Se nenhum produto servir, deixe productCode vazio. ' +
  'Ignore saudações e conversa. Não invente itens nem medidas: se a medida não foi dita, deixe o campo vazio. ' +
  'Retorne apenas JSON válido conforme o schema.';

export function buildAIUserPrompt(rawText: string, catalog: Product[]): string {
  const catalogLines = catalog
    .slice(0, 300)
    .map(p => `${p.code} | ${p.name} | unidade ${p.unit} | R$ ${p.price}`)
    .join('\n');
  return (
    `CATÁLOGO DA SERRARIA (código | nome | unidade | preço):\n${catalogLines || '(vazio)'}\n\n` +
    `PEDIDO DO CLIENTE:\n"""${rawText}"""\n\n` +
    'Extraia TODOS os materiais pedidos.'
  );
}

// Schema no formato da API do Gemini (mesmos nomes de tipo do SDK: OBJECT, STRING...)
export const AI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    woodSpecies: {
      type: 'STRING',
      description: 'Espécie predominante (ex: Eucalipto, Pinus, Ipê). Eucalipto se não for dito.',
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            description: 'Um de: peca, regua, ripa, ripao, caibro, viga, tabua, prancha, pilar, tora, porteira, mesa.',
          },
          productCode: { type: 'STRING', description: 'Código do produto do catálogo que corresponde ao item, ou vazio.' },
          originalSnippet: { type: 'STRING', description: 'Trecho do pedido de onde o item saiu.' },
          quantity: { type: 'NUMBER', description: 'Quantidade de peças, OU metros totais se isLinearOrder=true.' },
          lengthMeters: { type: 'NUMBER', description: 'Comprimento de cada peça em metros (ex: 3, 4.5).' },
          widthCm: { type: 'NUMBER', description: 'Largura em cm (porteira: largura em metros).' },
          thicknessCm: { type: 'NUMBER', description: 'Espessura em cm.' },
          diameterCm: { type: 'NUMBER', description: 'Diâmetro em cm (tora ou mourão roliço).' },
          heightMeters: { type: 'NUMBER', description: 'Altura em metros (porteira).' },
          rails: { type: 'NUMBER', description: 'Número de réguas (porteira).' },
          hasBenches: { type: 'BOOLEAN', description: 'Se a mesa vem com bancos.' },
          isLinearOrder: { type: 'BOOLEAN', description: 'True só para metragem total corrida sem tamanho de peça.' },
        },
        required: ['type', 'quantity'],
      },
    },
  },
  required: ['items'],
};

function normalizeResult(parsed: any): { woodSpecies: string; items: AIDecodedItemPayload[] } {
  return {
    woodSpecies: (parsed && parsed.woodSpecies) || 'Eucalipto',
    items: Array.isArray(parsed?.items) ? parsed.items : [],
  };
}

function versionScore(name: string): number {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 0;
}

/** Descobre o melhor modelo "flash" disponível para a chave (e guarda no aparelho). */
async function resolveModel(apiKey: string, forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    try {
      const cached = localStorage.getItem(MODEL_STORAGE);
      if (cached) return cached;
    } catch {
      /* ignora */
    }
  }
  let chosen = 'gemini-flash-latest';
  try {
    const resp = await fetch(`${API_BASE}/models?pageSize=200`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      throw new Error('Chave da IA inválida ou sem permissão. Confira a chave em "Configurar IA".');
    }
    if (resp.ok) {
      const data = await resp.json();
      const names: string[] = (data.models || [])
        .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m: any) => String(m.name || '').replace(/^models\//, ''))
        .filter((n: string) => /^gemini-[\d.]+-flash/.test(n))
        .filter((n: string) => !/lite|image|tts|audio|live|embed|thinking|exp/.test(n));
      const stable = names.filter(n => !/preview/.test(n));
      const pool = stable.length ? stable : names;
      pool.sort((a, b) => versionScore(b) - versionScore(a) || a.length - b.length);
      if (pool[0]) chosen = pool[0];
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Chave da IA')) throw e;
    /* sem internet ou lista indisponível: usa o apelido estável */
  }
  try {
    localStorage.setItem(MODEL_STORAGE, chosen);
  } catch {
    /* ignora */
  }
  return chosen;
}

async function callGemini(apiKey: string, model: string, rawText: string, catalog: Product[]) {
  return fetch(`${API_BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
      contents: [{ role: 'user', parts: [{ text: buildAIUserPrompt(rawText, catalog) }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: AI_RESPONSE_SCHEMA,
      },
    }),
  });
}

async function decodeWithGemini(apiKey: string, rawText: string, catalog: Product[]) {
  let model = await resolveModel(apiKey);
  let resp = await callGemini(apiKey, model, rawText, catalog);
  if (resp.status === 404) {
    // Modelo salvo saiu do ar: descobre outro e tenta de novo uma vez
    model = await resolveModel(apiKey, true);
    resp = await callGemini(apiKey, model, rawText, catalog);
  }
  if (!resp.ok) {
    let detail = '';
    try {
      const err = await resp.json();
      detail = err?.error?.message || '';
    } catch {
      /* ignora */
    }
    if (resp.status === 400 && /api key/i.test(detail)) {
      throw new Error('Chave da IA inválida. Confira em "Configurar IA".');
    }
    if (resp.status === 429) {
      throw new Error('Limite grátis da IA atingido por agora. Tente de novo em alguns minutos.');
    }
    throw new Error(`IA respondeu erro ${resp.status}${detail ? ': ' + detail : ''}`);
  }
  const data = await resp.json();
  const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
  const text = parts
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('')
    .trim();
  if (!text) throw new Error('A IA não devolveu nenhum item.');
  return normalizeResult(JSON.parse(text));
}

/**
 * Decodifica o pedido com IA. Lança AIKeyMissingError se não houver chave e
 * nem servidor disponível (aí a tela usa o motor offline).
 */
export async function decodeOrderWithAI(rawText: string, catalog: Product[]): Promise<AIDecodeResult> {
  const key = getGeminiKey();
  if (key) {
    const r = await decodeWithGemini(key, rawText, catalog);
    return { ...r, via: 'gemini' };
  }

  // Sem chave: só funciona rodando no AI Studio (que tem o servidor com a chave)
  let resp: Response;
  try {
    resp = await fetch('/api/decode-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: rawText,
        catalog: catalog.slice(0, 300).map(p => ({ code: p.code, name: p.name, unit: p.unit, price: p.price })),
      }),
    });
  } catch {
    throw new AIKeyMissingError();
  }
  const ct = resp.headers.get('content-type') || '';
  if (!resp.ok || !ct.includes('application/json')) {
    throw new AIKeyMissingError();
  }
  const data = await resp.json();
  return { ...normalizeResult(data), via: 'server' };
}

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { AI_SYSTEM_INSTRUCTION, AI_RESPONSE_SCHEMA, buildAIUserPrompt } from './src/utils/aiOrderDecoder';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'orcafacil-pro' });
  });

  app.post('/api/decode-whatsapp', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: 'Chave da API Gemini não configurada no servidor (GEMINI_API_KEY).',
        code: 'MISSING_API_KEY',
      });
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText) {
      return res.status(400).json({ error: 'Texto do pedido não informado.' });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const catalog = Array.isArray(req.body?.catalog) ? req.body.catalog : [];
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
        contents: buildAIUserPrompt(rawText, catalog),
        config: {
          temperature: 0.1,
          systemInstruction: AI_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: AI_RESPONSE_SCHEMA as any,
        },
      });

      const jsonText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(jsonText);
      return res.json({
        woodSpecies: parsed.woodSpecies || 'Eucalipto',
        items: Array.isArray(parsed.items) ? parsed.items : [],
      });
    } catch (err: any) {
      console.error('Erro na rota /api/decode-whatsapp:', err);
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({
        error: err?.message || 'Falha ao consultar o serviço de decodificação inteligente.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OrçaFácil Pro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

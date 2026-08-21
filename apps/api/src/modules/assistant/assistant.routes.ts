import { Router } from 'express';
import { z } from 'zod';
import type { AssistantStatus } from '@cod/shared';
import { parseBody } from '../../http/validate.js';
import { checkAvailability } from '../../ai/ollama.js';
import { TOOLS } from '../../ai/tools.js';
import { runChat } from './assistant.service.js';

export const assistantRouter: Router = Router();

const chatSchema = z.object({
  // Teto de tamanho: um prompt gigante e caro de processar num modelo local e
  // e o vetor mais barato de abuso numa API de chat.
  message: z.string().trim().min(1, 'A mensagem esta vazia').max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .default([]),
});

/**
 * GET /api/assistant/status
 *
 * Consultada antes de a interface habilitar o campo de digitacao. Deixar o
 * usuario escrever uma pergunta para so depois descobrir que o modelo esta fora
 * do ar e desperdicar o tempo dele.
 */
assistantRouter.get('/status', async (_req, res, next) => {
  try {
    const availability = await checkAvailability();

    const body: AssistantStatus = {
      available: availability.available,
      model: availability.model,
      ...(availability.reason ? { reason: availability.reason } : {}),
      // A lista de ferramentas e publica de proposito: mostrar ao usuario o que
      // o assistente CONSEGUE consultar evita perguntas fora do alcance dele e
      // torna visivel que ele nao inventa — ele chama funcoes conhecidas.
      tools: Object.values(TOOLS).map((tool) => ({
        name: tool.definition.function.name,
        description: tool.definition.function.description,
      })),
    };

    res.json(body);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/assistant/chat
 *
 * Sem estado no servidor: o historico vem na requisicao. Para um painel
 * mono-usuario isso e mais simples e evita sessao a expirar. Num sistema com
 * varios usuarios e historico persistente, a conversa iria para o banco --
 * junto com o `usuario_id`, que continuaria vindo do servidor.
 */
assistantRouter.post('/chat', async (req, res, next) => {
  try {
    const { message, history } = parseBody(req, chatSchema);

    const response = await runChat(message, history, {
      // Identidade resolvida pelo middleware, nunca pelo corpo da requisicao.
      playerId: req.currentUser.playerId,
      gamertag: req.currentUser.gamertag,
    });

    res.json(response);
  } catch (error) {
    next(error);
  }
});

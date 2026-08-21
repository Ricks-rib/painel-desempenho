import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../db/client.js';
import { AppError } from './errors.js';
import { logger } from '../lib/logger.js';

/**
 * Identidade do usuario da requisicao.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ISTO EXISTE, SE LOGIN ESTA FORA DE ESCOPO
 * ---------------------------------------------------------------------------
 * Autenticacao real esta fora de escopo, mas AUTORIZACAO nao pode ser
 * retroencaixada. O ponto arquitetural e este:
 *
 *   o modelo decide O QUE perguntar; o sistema decide DE QUEM e o dado.
 *
 * Toda consulta "minha" da API deriva o dono daqui -- nunca de um `playerId`
 * que veio do cliente, e nunca de um argumento escolhido pelo LLM. Quando o
 * assistente conversacional chamar uma ferramenta, essa ferramenta vai receber
 * o `playerId` injetado por este middleware; o parametro sequer existe na
 * assinatura exposta ao modelo. Assim, nem prompt injection nem alucinacao do
 * modelo conseguem trocar de quem e o dado consultado, porque a escolha nunca
 * esteve ao alcance dele.
 *
 * Trocar isto por autenticacao de verdade e substituir o corpo desta funcao
 * por "validar o JWT e ler o sub". Nenhum service, repositorio ou ferramenta
 * do assistente precisa mudar -- e esse o teste de que a fronteira esta no
 * lugar certo.
 */

export interface CurrentUser {
  playerId: string;
  gamertag: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      currentUser: CurrentUser;
    }
  }
}

/**
 * Cache em memoria do processo. O usuario fixo nao muda em tempo de execucao;
 * ir ao banco a cada requisicao so para redescobrir isso seria desperdicio.
 * Com login real, este cache daria lugar a validacao do token.
 */
let cached: CurrentUser | null = null;

export async function resolveOwner(): Promise<CurrentUser> {
  if (cached) return cached;

  const owner = await prisma.player.findFirst({
    where: { isOwner: true },
    select: { id: true, gamertag: true },
  });

  if (!owner) {
    throw new AppError(
      503,
      'OWNER_NOT_SEEDED',
      'Nenhum jogador marcado como dono da conta. Rode `pnpm db:reset` para popular a base.',
    );
  }

  cached = { playerId: owner.id, gamertag: owner.gamertag };
  logger.debug('dono da conta resolvido', { ...cached });
  return cached;
}

/** Invalida o cache. Usado apos reseed em desenvolvimento. */
export function clearOwnerCache(): void {
  cached = null;
}

export function currentUserMiddleware() {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      req.currentUser = await resolveOwner();
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Resolve qual jogador uma consulta deve enxergar.
 *
 * Regra: sem `playerId` explicito, a resposta e sobre o dono da conta.
 *
 * Neste projeto o `playerId` do cliente e aceito, porque as telas de Jogadores
 * e o placar de partida mostram estatisticas publicas de leaderboard -- dado
 * que, no jogo, e publico mesmo. Num sistema com dado privado por usuario
 * (o painel de carteira que este projeto espelha), esta funcao NAO aceitaria o
 * parametro do cliente: devolveria sempre `currentUser.playerId`, e a
 * separacao entre carteiras seria reforcada no banco com row-level security.
 *
 * A distincao entre "dado publico de terceiro" e "dado privado de terceiro" e
 * decisao de produto, e precisa ser tomada explicitamente -- nao por descuido
 * de deixar um filtro de fora.
 */
export function resolveTargetPlayer(req: Request, requested?: string): string {
  return requested ?? req.currentUser.playerId;
}

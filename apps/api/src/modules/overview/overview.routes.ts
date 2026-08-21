import { Router } from 'express';
import { parseQuery, periodSchema, resolvePeriod } from '../../http/validate.js';
import { buildOverview } from './overview.service.js';

/**
 * GET /api/overview
 *
 * Rota unica para a tela inicial. Uma unica chamada devolve indicadores,
 * grafico de resultados, kills por classe de arma, estado da sincronizacao e
 * ranking.
 *
 * POR QUE UMA ROTA E NAO CINCO: a tela precisa das cinco coisas juntas, e o
 * periodo consultado tem de ser o mesmo em todas. Cinco chamadas paralelas
 * podem cruzar a virada de um dia e mostrar KPI de um periodo com grafico de
 * outro -- inconsistencia dificil de reproduzir e facil de evitar. Esta rota e
 * um BFF: existe para servir uma tela, nao para expor um recurso.
 *
 * O custo assumido: o contrato fica acoplado ao layout. Se a tela mudar muito,
 * a rota muda junto. Aceitavel para uma tela inicial estavel; se as
 * combinacoes se multiplicassem, seria o caso de GraphQL.
 */
export const overviewRouter: Router = Router();

overviewRouter.get('/', async (req, res, next) => {
  try {
    const query = parseQuery(req, periodSchema);
    const period = resolvePeriod(query);
    const overview = await buildOverview(period, req.currentUser.playerId);
    res.json(overview);
  } catch (error) {
    next(error);
  }
});

import * as evaluationService from '../services/evaluationService.js';
import * as simulationService from '../services/simulationService.js';

export async function evaluate(req, res) {
  const results = await evaluationService.playgroundEvaluate({
    project: req.project,
    body: req.validated.body,
  });
  res.json({ data: results });
}

export async function simulate(req, res) {
  const result = await simulationService.simulateFlag({
    project: req.project,
    flagKey: req.validated.params.flagKey,
    body: req.validated.body,
  });
  res.json({ data: result });
}
